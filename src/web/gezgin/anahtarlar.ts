/**
 * Gezgin ağacındaki düğüm anahtarları (aç/kapa durumu ve arama bunlarla tutulur): klasör, bağlantı,
 * veritabanı, şema, şemanın nesne klasörü, Şema nesnesi, gizli şemalar satırı.
 */
import { objectLabel, type FolderKeys } from '../../core/gezgin';

const SEP = '\u0000';
export const folderKey = (id: string) => `k${SEP}${id}`;
export const connKey = (id: string) => `b${SEP}${id}`;
export const dbKey = (id: string, db: string) => `v${SEP}${id}${SEP}${db}`;
export const schemaKey = (id: string, db: string, s: string) => `s${SEP}${id}${SEP}${db}${SEP}${s}`;
/** Şemanın klasör ağacının anahtarları: klasör türünü ve nesneyi içerir. */
export const schemaFolderKeys = (id: string, db: string, s: string): FolderKeys => ({
  folder: (f) => `n${SEP}${id}${SEP}${db}${SEP}${s}${SEP}${f.tur}`,
  // Etiket klasör içinde tekildir (aşırı yüklemeler argümanlarıyla ayrılır).
  object: (f, o) => `o${SEP}${id}${SEP}${db}${SEP}${s}${SEP}${f.tur}${SEP}${objectLabel(o)}`,
  childFolder: (f, o, c) => `c${SEP}${id}${SEP}${db}${SEP}${s}${SEP}${f.tur}${SEP}${o.ad}${SEP}${c.tur}`,
  child: (f, o, c, i) => `i${SEP}${id}${SEP}${db}${SEP}${s}${SEP}${f.tur}${SEP}${o.ad}${SEP}${c.tur}${SEP}${i.ad}`,
});
export const hiddenSchemasKey = (id: string, db: string) => `g${SEP}${id}${SEP}${db}`;
export const schemasOf = (id: string, db: string) => `${id}${SEP}${db}`;
