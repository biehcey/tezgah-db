/**
 * Gezgin ağacındaki düğüm anahtarları (aç/kapa durumu ve arama bunlarla tutulur): klasör, bağlantı,
 * veritabanı, şema, şema nesnesi, gizli şemalar satırı.
 */
const SEP = '\u0000';
export const folderKey = (id: string) => `k${SEP}${id}`;
export const connKey = (id: string) => `b${SEP}${id}`;
export const dbKey = (id: string, db: string) => `v${SEP}${id}${SEP}${db}`;
export const schemaKey = (id: string, db: string, s: string) => `s${SEP}${id}${SEP}${db}${SEP}${s}`;
export const tableKey = (id: string, db: string, s: string, t: string) => `t${SEP}${id}${SEP}${db}${SEP}${s}${SEP}${t}`;
export const hiddenSchemasKey = (id: string, db: string) => `g${SEP}${id}${SEP}${db}`;
export const schemasOf = (id: string, db: string) => `${id}${SEP}${db}`;
