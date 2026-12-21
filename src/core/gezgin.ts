/**
 * Kenar çubuğundaki gezgin ağacı (klasör › bağlantı › veritabanı › şema › tablo): tek arama
 * kutusunun neyi gösterip neyi açtığı, şemanın altındaki nesne klasörleri ve tablo satırındaki
 * tahmini satır sayısı.
 */
import { searchTables, type Catalog, type CatalogRelation, type RelationKind } from './katalog';

/** Aramaya giren düğüm: yalnızca bilinen (yüklenmiş) çocuklarıyla. Arama hiçbir şey yüklemez. */
export interface SearchNode {
  key: string;
  /** Sorgunun aranacağı metinler (ör. tabloda ad ve `şema.ad`). */
  metinler: readonly string[];
  cocuklar: readonly SearchNode[];
}

export interface TreeSearch {
  /** Görünen düğümler. */
  gorunen: ReadonlySet<string>;
  /** Altında eşleşme olduğu için açılan düğümler. */
  acik: ReadonlySet<string>;
}

/**
 * Büyük/küçük harf duyarsız alt dize araması; boş sorguda `null` (süzme yok). Eşleşen düğüm
 * atalarıyla görünür, atalar açılır. Altında eşleşme olmayan eşleşen düğüm kapalı kalır, altı
 * süzülmeden görünür (açılınca tamamı); altında eşleşme varsa yalnızca eşleşen yollar görünür.
 */
export function searchTree(nodes: readonly SearchNode[], query: string): TreeSearch | null {
  const q = query.trim().toLowerCase();
  if (q === '') return null;
  const gorunen = new Set<string>();
  const acik = new Set<string>();
  const showAll = (n: SearchNode) => {
    gorunen.add(n.key);
    n.cocuklar.forEach(showAll);
  };
  const visit = (n: SearchNode): boolean => {
    let below = false;
    for (const c of n.cocuklar) below = visit(c) || below;
    if (below) {
      gorunen.add(n.key);
      acik.add(n.key);
      return true;
    }
    if (n.metinler.some((m) => m.toLowerCase().includes(q))) {
      showAll(n);
      return true;
    }
    return false;
  };
  nodes.forEach(visit);
  return { gorunen, acik };
}

// --- Şema nesnelerinin klasörleri ---

/** Şemanın altındaki klasör türleri, gösterim sırasıyla. */
export type SchemaFolderKind = 'tablolar' | 'gorunumler' | 'matviewler';

/** Tablolar klasöründeki sıradan olmayan tablonun işareti: bölümlü (`p`) ya da foreign (`f`). */
export type ObjectMark = 'bolumlu' | 'foreign';

/** Klasördeki bir Şema nesnesi (şimdilik yalnızca ilişkiler). */
export interface SchemaObject {
  ad: string;
  isaret: ObjectMark | null;
  iliski: CatalogRelation;
}

export interface SchemaFolder {
  tur: SchemaFolderKind;
  baslik: string;
  sayi: number;
  /** Ada göre sıralı. */
  nesneler: SchemaObject[];
}

const RELATION_FOLDERS: readonly { tur: SchemaFolderKind; baslik: string; kinds: readonly RelationKind[] }[] = [
  { tur: 'tablolar', baslik: 'Tablolar', kinds: ['r', 'p', 'f'] },
  { tur: 'gorunumler', baslik: 'Görünümler', kinds: ['v'] },
  { tur: 'matviewler', baslik: "Materialized view'lar", kinds: ['m'] },
];

const MARKS: Partial<Record<RelationKind, ObjectMark>> = { p: 'bolumlu', f: 'foreign' };

/** Şemanın katalogdaki nesnelerinden sıralı klasörler; boş klasör yok. */
export function schemaFolders(catalog: Catalog, schema: string): SchemaFolder[] {
  const relations = searchTables(catalog, [schema], '');
  return RELATION_FOLDERS.flatMap(({ tur, baslik, kinds }) => {
    const nesneler = relations.filter((r) => kinds.includes(r.tur)).map((r) => ({ ad: r.ad, isaret: MARKS[r.tur] ?? null, iliski: r }));
    return nesneler.length === 0 ? [] : [{ tur, baslik, sayi: nesneler.length, nesneler }];
  });
}

/** Klasör ağacının düğüm anahtarları; arayüz kendi anahtar şemasını verir. */
export interface FolderKeys {
  folder: (folder: SchemaFolder) => string;
  object: (folder: SchemaFolder, object: SchemaObject) => string;
}

/**
 * Klasör ağacının arama düğümleri: nesne ad ve `şema.ad` ile aranır; klasör başlığı aranmaz,
 * altında eşleşme varsa açılır.
 */
export function folderSearchNodes(folders: readonly SchemaFolder[], schema: string, keys: FolderKeys): SearchNode[] {
  return folders.map((f) => ({
    key: keys.folder(f),
    metinler: [],
    cocuklar: f.nesneler.map((n) => ({ key: keys.object(f, n), metinler: [n.ad, `${schema}.${n.ad}`], cocuklar: [] })),
  }));
}

const ONDALIK = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 1 });

/** `pg_class.reltuples` kısa biçimde (`≈484`, `≈12k`, `≈2,3M`); hiç analiz edilmediyse (`-1`) boş. */
export function compactRowCount(reltuples: number): string {
  if (reltuples < 0) return '';
  const n = Math.round(reltuples);
  if (n < 1000) return `≈${n}`;
  const [deger, birim] = n < 999_500 ? [n / 1000, 'k'] : [n / 1_000_000, 'M'];
  return `≈${deger < 10 ? ONDALIK.format(deger) : Math.round(deger)}${birim}`;
}
