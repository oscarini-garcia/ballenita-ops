/**
 * El MCP (SPECS §14.83): quién puede entrar, qué ve y qué puede apuntar.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { baseDePrueba } from './d1.js';
import { aplicarCambio, crearCuenta, leerInstantanea } from '../src/repositorio.js';
import { emitirSesion } from '../src/sesion.js';
import trabajador from '../src/index.js';

const SECRETO = 'un secreto de pruebas suficientemente largo';

async function montar(persona = 'per_ana') {
  const db = baseDePrueba();
  const env = { DB: db, SESION_SECRETO: SECRETO };
  const fila = (tabla, id, campos) => aplicarCambio(db, { tabla, id, campos, updatedAt: '2026-08-01T00:00:00.000Z' });

  await fila('events', 'ev1', { name: 'Camping', currency: 'EUR', startDate: '2026-08-08', endDate: '2026-08-15' });
  await fila('families', 'fam_g', { eventId: 'ev1', name: 'García' });
  await fila('families', 'fam_p', { eventId: 'ev1', name: 'Pérez' });
  const gente = [['per_ana', 'Ana', 'fam_g', 'adulto'], ['per_leo', 'Leo', 'fam_g', 'niño'], ['per_luis', 'Luis', 'fam_p', 'adulto']];
  for (const [id, name, familyId, edad] of gente) {
    await fila('persons', id, { eventId: 'ev1', name, familyId, edad, pesoReparto: 1 });
  }
  await fila('plans', 'plan1', { eventId: 'ev1', titulo: 'Playa', estado: 'votando', votos: { per_luis: '👍' } });

  const cuenta = await crearCuenta(db, { id: 'cta_1', appleSub: 'sub_1', personId: persona });
  const sesion = await emitirSesion(SECRETO, cuenta, 'ios');
  const enlace = async (accion, metodo = 'POST') => {
    const r = await trabajador.fetch(new Request('https://api.test/api/mcp', {
      method: metodo,
      headers: { Authorization: `Bearer ${sesion}` },
      body: metodo === 'POST' ? JSON.stringify({ accion }) : undefined,
    }), env);
    return r.json();
  };
  const { url } = await enlace('crear');
  return { db, env, url, enlace };
}

const mandar = (env, url, cuerpo) => trabajador.fetch(
  new Request(url, { method: 'POST', body: JSON.stringify(cuerpo) }), env,
);

async function usar(env, url, name, args = {}) {
  const r = await mandar(env, url, { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } });
  const { result } = await r.json();
  return { texto: result.content[0].text, mal: Boolean(result.isError) };
}

const tablas = async (db) => (await leerInstantanea(db)).tables;

test('se presenta y enseña sus herramientas', async () => {
  const { env, url } = await montar();
  const hola = await (await mandar(env, url, { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } })).json();
  assert.equal(hola.result.protocolVersion, '2025-03-26');
  const aviso = await mandar(env, url, { jsonrpc: '2.0', method: 'notifications/initialized' });
  assert.equal(aviso.status, 202);
  const lista = await (await mandar(env, url, { jsonrpc: '2.0', id: 2, method: 'tools/list' })).json();
  assert.equal(lista.result.tools.length, 12);
  assert.ok(lista.result.tools.every((t) => t.inputSchema && !('run' in t)));
});

test('la base guarda la huella y no la clave', async () => {
  const { db, url, enlace } = await montar();
  const { mcpHash } = db.prepare('SELECT mcpHash FROM cuenta').first();
  assert.equal(mcpHash.length, 64);
  assert.ok(!url.includes(mcpHash));
  const estado = await enlace(undefined, 'GET');
  assert.equal(estado.activo, true);
  assert.ok(!('url' in estado));
});

test('una clave inventada, quitada, sustituida o de cuenta desactivada no entra', async () => {
  const { db, env, url, enlace } = await montar();
  const ping = { jsonrpc: '2.0', id: 1, method: 'ping' };
  assert.equal((await mandar(env, 'https://api.test/mcp/bm_inventada', ping)).status, 404);
  const { url: otra } = await enlace('crear');
  assert.equal((await mandar(env, url, ping)).status, 404);
  assert.equal((await mandar(env, otra, ping)).status, 200);
  db.prepare('UPDATE cuenta SET activa = 0').run();
  assert.equal((await mandar(env, otra, ping)).status, 404);
  db.prepare('UPDATE cuenta SET activa = 1').run();
  await enlace('quitar');
  assert.equal((await mandar(env, otra, ping)).status, 404);
});

test('un gasto se apunta repartido entre los que están, con su renglón del recap', async () => {
  const { db, env, url } = await montar();
  const r = await usar(env, url, 'apuntar_gasto', { importe: 30, descripcion: 'Hielo', categoria: 'bebida' });
  assert.equal(r.mal, false, r.texto);
  const t = await tablas(db);
  assert.equal(t.expenses[0].amountCents, 3000);
  assert.deepEqual(t.expenses[0].payers, [{ familyId: 'fam_g', amountCents: 3000 }]);
  assert.equal(t.expenses[0].participantIds.length, 3);
  assert.equal(t.registro[0].texto, 'apuntó «Hielo»');
  assert.equal(t.registro[0].personId, 'per_ana');
  assert.match((await usar(env, url, 'ver_saldos')).texto, /Pérez → García: 10,00/);
});

test('saldar sin importe paga lo que dicen las cuentas', async () => {
  const { db, env, url } = await montar();
  await usar(env, url, 'apuntar_gasto', { importe: 30 });
  const r = await usar(env, url, 'saldar_deuda', { de: 'perez', a: 'garcia' });
  assert.equal(r.mal, false, r.texto);
  assert.equal((await tablas(db)).settlements[0].amountCents, 1000);
});

test('un niño mira y vota, pero no apunta dinero', async () => {
  const { db, env, url } = await montar('per_leo');
  const gasto = await usar(env, url, 'apuntar_gasto', { importe: 5 });
  assert.equal(gasto.mal, true);
  assert.equal((await tablas(db)).expenses.length, 0);
  assert.equal((await usar(env, url, 'votar_plan', { plan: 'playa', voto: '👎' })).mal, false);
  assert.deepEqual((await tablas(db)).plans[0].votos, { per_luis: '👍', per_leo: '👎' });
});

test('ideas y compra: apuntar, marcar y consultar', async () => {
  const { db, env, url } = await montar();
  await usar(env, url, 'apuntar_idea', { titulo: 'Kayak' });
  assert.match((await usar(env, url, 'apuntar_idea', { titulo: 'kayak' })).texto, /ya estaba/);
  await usar(env, url, 'apuntar_compra', { texto: 'Sandía', categoria: 'fruta' });
  assert.match((await usar(env, url, 'ver_compra')).texto, /Sandía/);
  assert.equal((await usar(env, url, 'marcar_compra', { linea: 'sandia' })).mal, false);
  const t = await tablas(db);
  assert.equal(t.planIdeas.length, 1);
  assert.equal(t.shop[0].compradoPor, 'per_ana');
});

test('lo que no se entiende se pregunta y no se apunta', async () => {
  const { db, env, url } = await montar();
  assert.match((await usar(env, url, 'apuntar_gasto', { importe: 5, paga: 'Nadie' })).texto, /García/);
  assert.equal((await usar(env, url, 'apuntar_gasto', { importe: -1 })).mal, true);
  assert.equal((await tablas(db)).expenses.length, 0);
});

test('las consultas contestan', async () => {
  const { env, url } = await montar();
  for (const h of ['ver_viaje', 'ver_saldos', 'ver_gastos', 'ver_agenda', 'ver_planes', 'ver_compra']) {
    const r = await usar(env, url, h);
    assert.equal(r.mal, false, `${h}: ${r.texto}`);
  }
});
