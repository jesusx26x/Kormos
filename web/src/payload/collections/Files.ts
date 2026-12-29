import path from "node:path";
import { APIError, type CollectionConfig } from "payload";
import { anyone, hiddenFromNonEditors, siteEditor } from "../access";
import { revalidateCollection } from "../hooks";
import { guardUpload } from "../storage";

// El tipo lo decide la extensión, no lo que diga el navegador: así ningún archivo se abre como página web
const FORMATS: Record<string, string> = { skp: "application/octet-stream", dwg: "application/octet-stream", pdf: "application/pdf" };
const extensionOf = (name: string) => path.extname(name).slice(1).toLowerCase();

/** Archivos de descarga libre de cada pieza: SketchUp, AutoCAD y ficha técnica. */
export const Files: CollectionConfig = {
  slug: "archivos",
  labels: { singular: "Archivo", plural: "Archivos 3D y fichas" },
  admin: {
    hidden: hiddenFromNonEditors,
    group: "Biblioteca",
    hideAPIURL: true,
    useAsTitle: "filename",
    defaultColumns: ["filename", "format", "filesize", "updatedAt"],
    components: { beforeListTable: ["/payload/admin/StorageMeter#StorageNotice"] },
    description: "Modelos SketchUp (.skp), planos AutoCAD (.dwg) y fichas técnicas (.pdf). Se descargan libremente desde la ficha de cada pieza. Máximo 75 MB por archivo.",
  },
  access: { read: anyone, create: siteEditor, update: siteEditor, delete: siteEditor },
  upload: {
    staticDir: path.resolve(process.cwd(), "uploads/archivos"),
    // Los navegadores no reconocen el tipo de un .skp ni de un .dwg y la subida
    // directa a Blob rechaza un archivo sin tipo. La extensión se valida abajo.
    allowRestrictedFileTypes: true,
    // Sin «pegar un enlace»: el servidor iría a buscar cualquier dirección que le escriban
    pasteURL: false,
  },
  hooks: {
    beforeOperation: [
      guardUpload,
      ({ args, req }) => {
        const type = req.file && FORMATS[extensionOf(req.file.name)];
        if (type) req.file!.mimetype = type;
        return args;
      },
    ],
    beforeValidate: [
      ({ data, req }) => {
        const name = req.file?.name ?? data?.filename;
        if (!name || !data) return data;
        const ext = extensionOf(name);
        if (!Object.hasOwn(FORMATS, ext)) {
          // 400 con mensaje visible en el panel (no un error del servidor)
          throw new APIError("Solo se aceptan archivos .skp, .dwg o .pdf.", 400, null, true);
        }
        data.format = ext;
        return data;
      },
    ],
    ...revalidateCollection(["catalogo"]),
  },
  fields: [
    // Campo propio de las subidas: solo se cambia cómo se ve en la lista
    { name: "filesize", label: "Tamaño del archivo", type: "number", admin: { components: { Cell: "/payload/admin/cells#FileSizeCell" } } },
    {
      name: "format",
      label: "Formato",
      type: "select",
      options: [
        { label: "SketchUp (.skp)", value: "skp" },
        { label: "AutoCAD (.dwg)", value: "dwg" },
        { label: "Ficha técnica (.pdf)", value: "pdf" },
      ],
      admin: { readOnly: true, position: "sidebar", description: "Se detecta por la extensión del archivo." },
    },
  ],
};
