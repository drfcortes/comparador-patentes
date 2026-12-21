# Comparador de Patentes

Herramienta de apoyo al cotejo documental. No sustituye el examen técnico ni jurídico.

- **Búsquedas:** organiza conceptos y genera consultas para Espacenet y PATENTSCOPE. Importa y exporta la estrategia en formatos de hoja de cálculo.
- **Comparación:** compara la solicitud frente a documentos D con MiniLM multilingüe en el navegador. La EPO recibe solo el identificador de la publicación que se consulta, no el texto del expediente. También puedes cargar reivindicaciones manualmente.
- **Expediente:** genera estrategia y novedad en Excel, oficio editable en Word e informe en PDF. Los capítulos y fundamentos del oficio los selecciona el examinador. Los borradores se guardan en el navegador; el expediente se puede respaldar en JSON.

## Desarrollo

```sh
npm ci
npm run dev
npm run build
npm exec -- vitest run
```

En Cloudflare Pages, usa `npm run build` como comando y `dist` como directorio de salida. Para la función `/api/patents`, configura tres secretos de ejecución: `EPO_OPS_KEY`, `EPO_OPS_SECRET` y `PATENTS_API_KEY`. El último es una clave distinta, que se introduce en el comparador para limitar quién consume la cuota. No incluyas ninguno en el código, en archivos de ejemplo ni en el navegador como variable de compilación. La carga manual no necesita credenciales.
