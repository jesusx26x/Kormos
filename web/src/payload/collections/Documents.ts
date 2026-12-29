import crypto from "node:crypto";
import path from "node:path";
import { APIError, type CollectionBeforeOperationHook, type CollectionConfig } from "payload";
import { nobody, nobodyField } from "../access";
import { auditHooks } from "../audit/record";
import { privateStorageReady, protectHeaders } from "../privateStorage";
import { canManageFinance, canRecordExpenses } from "../roles";
import { checkDocumentSpace } from "../storage";

const EXTENSIONS: Record<string, string> = { "application/pdf": ".pdf", "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp" };

const prepareUpload: CollectionBeforeOperationHook = async ({ args, operation, req }) => {
  if (operation !== "create" || !req.file) return args;
  if (!privateStorageReady()) {
    throw new APIError("Falta conectar el almacén privado (DOCUMENTOS_READ_WRITE_TOKEN). Avisa a quien administra el sitio.", 503, null, true);
  }
  const { file } = req;
  const extension = EXTENSIONS[file.mimetype];
  if (!extension) throw new APIError("Solo se aceptan fotos (JPG, PNG o WebP) y archivos PDF.", 400, null, true);
  await checkDocumentSpace(req.payload, file.size);
  // Nombre al azar: dos celulares suben "image.jpg" a la vez, y el nombre puede traer datos del cliente
  req.context.originalName = file.name;
  file.name = `${crypto.randomUUID()}${extension}`;
  return args;
};

/**
 * Recibos, comprobantes y facturas. Privados y definitivos: se suben una vez y
 * no se reemplazan ni se borran, tampoco desde la API. Se conectan a los gastos
 * y facturas en las fases siguientes; hasta entonces no salen en el menú.
 */
export const Documents: CollectionConfig = {
  slug: "documentos",
  labels: { singular: "Documento", plural: "Documentos" },
  admin: { hidden: true, useAsTitle: "originalName" },
  access: {
    read: ({ req }) => {
      if (canManageFinance(req.user)) return true;
      // El personal autorizado solo ve lo que subió
      return canRecordExpenses(req.user) && req.user ? { owner: { equals: req.user.id } } : false;
    },
    create: ({ req }) => canRecordExpenses(req.user),
    update: nobody,
    delete: nobody,
  },
  disableDuplicate: true,
  upload: {
    staticDir: path.resolve(process.cwd(), "uploads/documentos"),
    mimeTypes: Object.keys(EXTENSIONS),
    crop: false,
    focalPoint: false,
    pasteURL: false,
    modifyResponseHeaders: ({ headers }) => protectHeaders(headers),
  },
  hooks: {
    beforeOperation: [prepareUpload],
    beforeChange: [
      ({ data, operation, req }) => {
        if (operation !== "create") return data;
        data.owner = req.user?.id ?? null;
        data.originalName = typeof req.context.originalName === "string" ? req.context.originalName.slice(0, 200) : null;
        if (req.file?.data?.length) data.sha256 = crypto.createHash("sha256").update(req.file.data).digest("hex");
        return data;
      },
    ],
    ...auditHooks([{ name: "filename", label: "Archivo" }, { name: "sha256", label: "Huella" }], "originalName"),
  },
  fields: [
    { name: "originalName", label: "Nombre original", type: "text", access: { create: nobodyField } },
    { name: "owner", label: "Lo subió", type: "relationship", relationTo: "usuarios", index: true, access: { create: nobodyField } },
    // Permite demostrar que el archivo es el mismo que se guardó
    { name: "sha256", label: "Huella del archivo", type: "text", index: true, access: { create: nobodyField } },
  ],
};
