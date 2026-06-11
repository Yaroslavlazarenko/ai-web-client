// src/utils/constants.ts
// Единый список поддерживаемых расширений и MIME-типов для инпутов загрузки файлов
export const ALLOWED_FILE_TYPES = "image/*,text/*,text/plain,.ts,.js,.vue,.py,.md,.pdf,application/pdf,.doc,.docx,.csv,.xlsx,.xlsm,.xlsb,.xls,.ods,.epub,.pptx,.json,.xml,.yaml,.yml,.html,.css,.scss,.jsx,.tsx,.sh,.bash,.sql,.ini,.log,.java,.c,.cpp,.h,.hpp,.go,.rs,.php,.rb,.swift,.kt,.cs";

// Для инпута общих файлов на мобильных (убираем image/* чтобы ОС не открывала камеру/галерею)
// Использование text/*,application/* заменяет перечисление 50 расширений и сразу открывает проводник файлов.
export const DOCUMENT_FILE_TYPES = "text/*,application/*";