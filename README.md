# TILIN VENTAS — tienda virtual para Pterodactyl

## Incluye
- Registro e inicio de sesión de clientes.
- Panel de administrador protegido por rol.
- Alta de productos, precio, categoría, descripción e imagen.
- Ocultar/publicar y eliminar productos.
- Pedidos de clientes e historial.
- Actualización de estado del pedido.
- Sesiones guardadas en SQLite.
- Catálogo adaptable a celulares.

## Requisitos
- Pterodactyl con Node.js 18 o superior.
- Un servidor/instancia propio para la tienda. Puede estar en el mismo panel que CHECHE BOT, pero debe tener **otro servidor y otro puerto**. No uses el mismo proceso ni el mismo puerto del bot.

## Instalación en Pterodactyl
1. Crea un servidor nuevo con la imagen de Node.js 18 o superior.
2. Sube y descomprime el contenido de este ZIP en el directorio principal del servidor.
3. Copia `.env.example` como `.env`.
4. Edita `.env` y cambia obligatoriamente `SESSION_SECRET`, `ADMIN_EMAIL` y `ADMIN_PASSWORD`.
5. En el apartado Startup, configura el comando de inicio como `npm start`.
6. En el apartado de variables/puerto, usa el puerto asignado por Pterodactyl. Si el panel permite variables, configura `PORT` con ese puerto.
7. Inicia el servidor. En la consola ejecuta `npm install` si tu egg no instala dependencias automáticamente; después reinicia.
8. Abre la dirección asignada por tu hosting.

## Primer acceso de administrador
Los datos se crean desde `.env` la primera vez que arranca la aplicación:
- Correo: el valor de `ADMIN_EMAIL`.
- Contraseña: el valor de `ADMIN_PASSWORD`.

Cambia la contraseña de ejemplo antes de publicar. Si ya se creó el administrador, cambiar esas variables después no cambia su contraseña existente. La base de datos está en `data/store.json`.

## Pagos
Esta primera versión registra pedidos, pero **no cobra automáticamente**. Coordina el pago por transferencia/depósito con el cliente y confirma el pedido desde el panel. No introduzcas datos de tarjetas en esta aplicación. Para pagos automáticos se debe integrar después una pasarela oficial (por ejemplo, Mercado Pago) con sus credenciales privadas guardadas solo en el servidor.

## Archivos y respaldo
- `data/store.json`: usuarios, productos y pedidos.
- `data/sessions.sqlite`: sesiones.
- `public/uploads/`: imágenes de productos.

Haz copias de seguridad periódicas de `data/` y `public/uploads/`. No borres esos directorios al actualizar.

## Seguridad antes de producción
- Usa HTTPS desde tu hosting/proxy para que las cookies seguras funcionen.
- Configura una contraseña de administrador fuerte y única.
- Mantén Node.js y dependencias actualizados.
- Limita el acceso al panel Pterodactyl.
- No compartas `.env`, `data/` ni copias de la base de datos.
- Esta versión no incluye recuperación de contraseña por correo ni integración de pagos automáticos.
