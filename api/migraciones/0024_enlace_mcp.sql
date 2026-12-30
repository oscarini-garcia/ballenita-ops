-- El enlace personal del MCP (SPECS §14.83).
--
-- Se guarda la huella SHA-256 de la clave y no la clave: una copia de la base no
-- abre ninguna puerta. Nulo = esa cuenta no tiene enlace, y generar otro
-- sobrescribe el anterior, que es como se revoca.
ALTER TABLE cuenta ADD COLUMN mcpHash TEXT;
ALTER TABLE cuenta ADD COLUMN mcpCreado TEXT;
