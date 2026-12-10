# Caja Clara · Grupo 06

Caja Clara es una aplicación web que se puede instalar en el celular. Sirve para registrar comprobantes de una bodega y enviarlos a la contadora para su revisión. Para la demostración se pueden usar las boletas de prueba que vienen en la app.

## Cómo se hizo

Usamos **HTML, CSS y JavaScript** para la interfaz, **Python** para el servidor y **SQLite** para guardar los datos. Las pantallas y las imágenes están en `public/`, y el código del servidor está en `caja_clara/`.

## Cómo funciona sin internet

Primero inicia sesión con internet. Si pierdes la conexión, la app guarda el comprobante y su foto en el celular y muestra **Por sincronizar**. Cuando vuelve la conexión, la app lo sube y el estado cambia a **Listo**.

## Cómo probarla

Abre la [demo de Caja Clara](https://www.notiseguros.com/proyecto/uni/). Para probarla en tu computadora, abre una terminal en la carpeta `CajaClara` y ejecuta estos comandos con Python 3.11 o posterior. El primero crea los perfiles de prueba y muestra sus códigos cuando se crean.

```sh
python server.py provision
python server.py
```

Luego abre [Caja Clara en local](http://localhost:3174/proyecto/uni/).

## Dónde está publicada

La app está alojada en un VPS. Nginx recibe las visitas del dominio por HTTPS en el puerto `443` y las envía a la aplicación Python, que usa el puerto interno `3174`.
