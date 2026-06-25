// src/utils/constants.ts

/** `accept` value for the main attachment input: explicit extensions + MIME types
 *  for images, text, code, PDFs and Office documents. */
export const ALLOWED_FILE_TYPES = "image/*,text/*,text/plain,.ts,.js,.vue,.py,.md,.pdf,application/pdf,.doc,.docx,.csv,.xlsx,.xlsm,.xlsb,.xls,.ods,.epub,.pptx,.json,.xml,.yaml,.yml,.html,.css,.scss,.jsx,.tsx,.sh,.bash,.sql,.ini,.log,.java,.c,.cpp,.h,.hpp,.go,.rs,.php,.rb,.swift,.kt,.cs";

/** `accept` value for the document-only input. Uses `text/*,application/*` wildcards
 *  instead of listing extensions so mobile OSes open the file browser directly
 *  rather than the camera/gallery (which `image/*` would trigger). */
export const DOCUMENT_FILE_TYPES = "text/*,application/*";