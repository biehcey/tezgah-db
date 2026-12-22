/**
 * DDL görünümünün metni: sunucunun katalogdan okuduğu satırlardan (Postgres'in `pg_get_*def`
 * çıktıları dahil) `;` ile biten ifadeler kurulur. Adlar şema nitelikli ve gerekiyorsa tırnaklıdır.
 * Her `tur` için bir okuyucu (sunucu, `src/server/ddl.ts`) ve bir üretici (burada) vardır; yeni tür
 * ikisini ekler. Sahiplik, yetkiler ve policy'ler yazılmaz.
 */
import type { SearchParams } from './gecmis-filtresi';
import { sqlLiteral } from './grid/sql';
import type { ChildFolderKind } from './gezgin';
import type { CatalogFunction, RelationKind } from './katalog';
import { identSql } from './tamamlama/adlar';

export const DDL_TURLERI = ['tablo', 'gorunum', 'matview', 'fonksiyon', 'prosedur', 'aggregate', 'sequence', 'index', 'trigger'] as const;
export type DdlTuru = (typeof DDL_TURLERI)[number];

/** Aşırı yüklemeyi seçen kimlik argümanlarını isteyen türler. */
const ARGUMANLI: readonly DdlTuru[] = ['fonksiyon', 'prosedur', 'aggregate'];
/** Ait olduğu tablonun adını isteyen türler. */
const TABLOLU: readonly DdlTuru[] = ['index', 'trigger'];

/** `GET …/ddl` isteği: nesne adlarla (ham, tırnaksız) seçilir. */
export interface DdlIstegi {
  tur: DdlTuru;
  sema: string;
  ad: string;
  /** Fonksiyon, prosedür, aggregate: `pg_get_function_identity_arguments` metni (boş olabilir). */
  argumanlar?: string;
  /** Index ve trigger: ait olduğu ilişkinin adı (aynı şemada). */
  tablo?: string;
}

export interface DdlYaniti {
  ddl: string;
}

/** `404` gövdesinin `hata` değeri: nesne katalogda yok (gezgin eski bir katalogdan geliyor). */
export const NESNE_YOK = 'nesne-yok';

/** Sorgu parametrelerinden istek; eksik ya da geçersiz parametrede `null` (`400`). */
export function parseDdlRequest(params: SearchParams): DdlIstegi | null {
  const tur = params.get('tur');
  const sema = params.get('sema');
  const ad = params.get('ad');
  if (!tur || !(DDL_TURLERI as readonly string[]).includes(tur) || !sema || !ad) return null;
  const istek: DdlIstegi = { tur: tur as DdlTuru, sema, ad };
  if (ARGUMANLI.includes(istek.tur)) {
    const argumanlar = params.get('argumanlar');
    if (argumanlar === null) return null;
    istek.argumanlar = argumanlar;
  }
  if (TABLOLU.includes(istek.tur)) {
    const tablo = params.get('tablo');
    if (!tablo) return null;
    istek.tablo = tablo;
  }
  return istek;
}

/** Fonksiyon klasöründeki aşırı yüklemenin DDL isteği: window fonksiyonu `fonksiyon`, aggregate `aggregate`. */
export function functionDdlRequest(f: CatalogFunction): DdlIstegi {
  const tur: DdlTuru = f.tur === 'p' ? 'prosedur' : f.tur === 'a' ? 'aggregate' : 'fonksiyon';
  return { tur, sema: f.sema, ad: f.ad, argumanlar: f.kimlikArgumanlari };
}

/** İlişki türünün DDL türü: tablo (bölümlü ve foreign dahil), view, matview. */
const RELATION_DDL: Record<RelationKind, DdlTuru> = { r: 'tablo', p: 'tablo', f: 'tablo', v: 'gorunum', m: 'matview' };

/** İlişki satırının DDL isteği; türü bilinmiyorsa (`kind` verilmemiş) `null`: menüde "DDL'i göster" yok. */
export function relationDdlRequest(sema: string, ad: string, kind: RelationKind | undefined): DdlIstegi | null {
  return kind ? { tur: RELATION_DDL[kind], sema, ad } : null;
}

export const sequenceDdlRequest = (sema: string, ad: string): DdlIstegi => ({ tur: 'sequence', sema, ad });

/** Tablonun (view'ın, materialized view'ın) altındaki bir index ya da trigger. */
export interface SchemaChildRef {
  sema: string;
  /** Index'in ya da trigger'ın ilişkisi. */
  iliski: string;
  tur: ChildFolderKind;
  ad: string;
}

/** Index ya da trigger'ın DDL isteği: aynı ad başka tablolarda da olabilir, tablosuyla seçilir. */
export const childDdlRequest = (child: SchemaChildRef): DdlIstegi => ({
  tur: child.tur === 'indexler' ? 'index' : 'trigger',
  sema: child.sema,
  ad: child.ad,
  tablo: child.iliski,
});

/**
 * Index ya da trigger'ın "Adı kopyala" metni: index adı şema nitelikli; trigger şemaya değil
 * tablosuna aittir (`… ON tablo`), adı tek başına.
 */
export const childCopyName = (child: SchemaChildRef): string =>
  child.tur === 'indexler' ? nitelikliAd(child.sema, child.ad) : identSql(child.ad);

/** İsteğin URL parametreleri (`new URLSearchParams(...)` için). */
export function ddlSearchParams(istek: DdlIstegi): Record<string, string> {
  const params: Record<string, string> = { tur: istek.tur, sema: istek.sema, ad: istek.ad };
  if (istek.argumanlar !== undefined) params.argumanlar = istek.argumanlar;
  if (istek.tablo !== undefined) params.tablo = istek.tablo;
  return params;
}

/** `şema.ad`, parçaları gerekiyorsa tırnaklı. */
export const nitelikliAd = (sema: string, ad: string) => `${identSql(sema)}.${identSql(ad)}`;

/** Sondaki boşluk ve `;` atılmış, tek `;` ile biten ifade. */
const ifade = (metin: string) => `${metin.trimEnd().replace(/;+$/, '').trimEnd()};`;

/** `COMMENT ON <nesne> <ad> IS '…';`; açıklama yoksa `null`. */
const aciklamaIfadesi = (nesne: string, ad: string, aciklama: string | null) =>
  aciklama === null ? null : `COMMENT ON ${nesne} ${ad} IS ${sqlLiteral(aciklama)};`;

/** İfadeler boş satırla ayrılır; metin satır sonuyla biter. */
const birlestir = (ifadeler: (string | null)[]) => `${ifadeler.filter((s) => s !== null).join('\n\n')}\n`;

/** View ve materialized view: `pg_get_viewdef(oid, true)` ve `obj_description`. */
export interface ViewSatiri {
  sema: string;
  ad: string;
  tanim: string;
  aciklama: string | null;
}

/** Ad sırası (kod noktası; sunucunun `ORDER BY`'ından bağımsız, kararlı). */
export const adaGore = <T extends { ad: string }>(liste: readonly T[]): T[] => [...liste].sort((a, b) => (a.ad < b.ad ? -1 : a.ad > b.ad ? 1 : 0));

/** View: tanımı, ada göre trigger'ları (`INSTEAD OF` vb.) ve açıklaması. */
export function viewDdl({ sema, ad, tanim, aciklama }: ViewSatiri, triggerlar: readonly TriggerSatiri[] = []): string {
  const nitelikli = nitelikliAd(sema, ad);
  return birlestir([
    ifade(`CREATE OR REPLACE VIEW ${nitelikli} AS\n${tanim}`),
    ...adaGore(triggerlar).flatMap(triggerIfadeleri),
    aciklamaIfadesi('VIEW', nitelikli, aciklama),
  ]);
}

/**
 * Index: `pg_get_indexdef` ve `obj_description`; PK, unique ya da exclusion constraint'inin
 * index'iyse (`pg_constraint.conindid`) constraint'in adı, `pg_get_constraintdef` metni ve açıklaması.
 */
export interface IndexSatiri {
  sema: string;
  /** Index'in ilişkisi (tablo, bölümlü tablo ya da materialized view; aynı şemada). */
  tablo: string;
  ad: string;
  tanim: string;
  aciklama: string | null;
  kisitAdi: string | null;
  kisitTanimi: string | null;
  kisitAciklamasi: string | null;
}

/** `CREATE [UNIQUE] INDEX ad ON ONLY`: ad tırnaklıysa içinde ` ON ONLY ` geçebilir. */
const ON_ONLY = /^(CREATE (?:UNIQUE )?INDEX (?:"(?:[^"]|"")*"|[^\s"]+) ON )ONLY /;

/**
 * Index'in ifadeleri (tablo ve materialized view DDL'i de kullanır): constraint'e bağlıysa
 * `ALTER TABLE … ADD CONSTRAINT`, değilse `pg_get_indexdef`; ardından açıklamaları.
 * Bölümlü tablonun index'inde `pg_get_indexdef` `ON ONLY` verir; partition'lar varken çalıştırılınca
 * partition'lara inmeyen geçersiz bir index kurar, o yüzden `ON` yazılır.
 */
export function indexIfadeleri(i: IndexSatiri): string[] {
  const tablo = nitelikliAd(i.sema, i.tablo);
  const kisit =
    i.kisitAdi !== null && i.kisitTanimi !== null
      ? [
          ifade(`ALTER TABLE ${tablo} ADD CONSTRAINT ${identSql(i.kisitAdi)} ${i.kisitTanimi}`),
          aciklamaIfadesi('CONSTRAINT', `${identSql(i.kisitAdi)} ON ${tablo}`, i.kisitAciklamasi),
        ]
      : [ifade(i.tanim.replace(ON_ONLY, '$1'))];
  return [...kisit, aciklamaIfadesi('INDEX', nitelikliAd(i.sema, i.ad), i.aciklama)].filter((s) => s !== null);
}

export function indexDdl(i: IndexSatiri): string {
  return birlestir(indexIfadeleri(i));
}

/** Trigger: `pg_get_triggerdef(oid, true)` ve `obj_description`. */
export interface TriggerSatiri {
  sema: string;
  /** Trigger'ın tablosu ya da view'ı (aynı şemada). */
  tablo: string;
  ad: string;
  tanim: string;
  aciklama: string | null;
}

/** Trigger'ın ifadeleri (tablo ve view DDL'i de kullanır): tanımı ve açıklaması. */
export function triggerIfadeleri(t: TriggerSatiri): string[] {
  const aciklama = aciklamaIfadesi('TRIGGER', `${identSql(t.ad)} ON ${nitelikliAd(t.sema, t.tablo)}`, t.aciklama);
  return aciklama === null ? [ifade(t.tanim)] : [ifade(t.tanim), aciklama];
}

export function triggerDdl(t: TriggerSatiri): string {
  return birlestir(triggerIfadeleri(t));
}

/**
 * Tablo (`relkind` `r`), bölümlü tablo (`p`) ve foreign tablo (`f`): `pg_class` satırı. Partition'da
 * ebeveyn ve sınır (`pg_get_expr(relpartbound)`: `FOR VALUES …` ya da `DEFAULT`), bölümlü tabloda
 * `pg_get_partkeydef`, foreign tabloda sunucu ve `ftoptions` (`ad=değer`).
 */
export interface TabloSatiri {
  sema: string;
  ad: string;
  tur: 'r' | 'p' | 'f';
  bolumAnahtari: string | null;
  ebeveynSema: string | null;
  ebeveynAd: string | null;
  bolumSiniri: string | null;
  sunucu: string | null;
  secenekler: string[] | null;
  aciklama: string | null;
}

/** Kolon (`attnum` sırasıyla); ifadeler `pg_get_expr` metni. */
export interface KolonSatiri {
  ad: string;
  /** `format_type(atttypid, atttypmod)`. */
  tip: string;
  collationSema: string | null;
  collation: string | null;
  /** Kolonun collation'ı tipin varsayılanı mı (`attcollation = typcollation`). */
  tipCollationu: boolean;
  varsayilan: string | null;
  /** Generated kolonun ifadesi; `generatedTur` `s` (stored) ya da `v` (virtual, Postgres 18). */
  generated: string | null;
  generatedTur: 's' | 'v' | null;
  /** `attidentity`: `a` (ALWAYS), `d` (BY DEFAULT). */
  identity: 'a' | 'd' | null;
  notNull: boolean;
  aciklama: string | null;
}

/** Tablonun kendi (`conislocal`) constraint'i: `p`, `u`, `c`, `f`, `x`; tanım `pg_get_constraintdef`. */
export interface KisitSatiri {
  ad: string;
  tur: 'p' | 'u' | 'c' | 'f' | 'x';
  tanim: string;
  aciklama: string | null;
}

export interface TabloDdlGirdisi {
  tablo: TabloSatiri;
  kolonlar: readonly KolonSatiri[];
  kisitlar: readonly KisitSatiri[];
  /** Tablonun index'leri; constraint'e bağlı olanlar constraint olarak yazıldığından yalnızca açıklamalarıyla. */
  indexler: readonly IndexSatiri[];
  triggerlar: readonly TriggerSatiri[];
}

const KISIT_SIRASI = ['p', 'u', 'c', 'f', 'x'] as const;

function kolonTanimi(k: KolonSatiri): string {
  const parcalar = [identSql(k.ad), k.tip];
  if (k.collation !== null && !k.tipCollationu)
    parcalar.push(`COLLATE ${k.collationSema === null ? identSql(k.collation) : nitelikliAd(k.collationSema, k.collation)}`);
  if (k.varsayilan !== null) parcalar.push(`DEFAULT ${k.varsayilan}`);
  if (k.generated !== null) parcalar.push(`GENERATED ALWAYS AS (${k.generated}) ${k.generatedTur === 'v' ? 'VIRTUAL' : 'STORED'}`);
  if (k.identity !== null) parcalar.push(`GENERATED ${k.identity === 'a' ? 'ALWAYS' : 'BY DEFAULT'} AS IDENTITY`);
  if (k.notNull) parcalar.push('NOT NULL');
  return parcalar.join(' ');
}

/** `ftoptions` öğesi `ad=değer`: değer `=` içerebilir, ilk `=`'ten bölünür. */
function secenek(oge: string): string {
  const i = oge.indexOf('=');
  return i < 0 ? identSql(oge) : `${identSql(oge.slice(0, i))} ${sqlLiteral(oge.slice(i + 1))}`;
}

/**
 * Tablo: `CREATE [FOREIGN] TABLE` (kolonlar, ardından constraint'ler PK, unique, check, FK, exclusion
 * ve ada göre); partition'da kolonlar ebeveynden gelir (`PARTITION OF … FOR VALUES …`), yalnızca kendi
 * constraint'leri yazılır. Ardından constraint dışı index'ler, trigger'lar ve açıklamalar.
 */
export function tabloDdl({ tablo: t, kolonlar, kisitlar, indexler, triggerlar }: TabloDdlGirdisi): string {
  const nitelikli = nitelikliAd(t.sema, t.ad);
  const partition = t.ebeveynAd !== null && t.ebeveynSema !== null && t.bolumSiniri !== null;
  const siraliKisitlar = adaGore(kisitlar).sort((a, b) => KISIT_SIRASI.indexOf(a.tur) - KISIT_SIRASI.indexOf(b.tur));
  const ogeler = [
    ...(partition ? [] : kolonlar.map(kolonTanimi)),
    ...siraliKisitlar.map((k) => `CONSTRAINT ${identSql(k.ad)} ${k.tanim}`),
  ];
  const govde = ogeler.length === 0 ? '' : `(\n${ogeler.map((o) => `    ${o}`).join(',\n')}\n)`;
  const satirlar = [`CREATE ${t.tur === 'f' ? 'FOREIGN TABLE' : 'TABLE'} ${nitelikli}`];
  if (partition) {
    satirlar[0] += ` PARTITION OF ${nitelikliAd(t.ebeveynSema!, t.ebeveynAd!)}${govde ? ` ${govde}` : ''}`;
    satirlar.push(t.bolumSiniri!);
  } else satirlar[0] += ` ${govde || '()'}`;
  if (t.tur === 'p' && t.bolumAnahtari !== null) satirlar.push(`PARTITION BY ${t.bolumAnahtari}`);
  if (t.tur === 'f' && t.sunucu !== null) {
    satirlar.push(`SERVER ${identSql(t.sunucu)}`);
    if (t.secenekler?.length) satirlar.push(`OPTIONS (${t.secenekler.map(secenek).join(', ')})`);
  }
  const indexIfadeleriTablo = adaGore(indexler).flatMap((i) =>
    i.kisitAdi === null ? indexIfadeleri(i) : [aciklamaIfadesi('INDEX', nitelikliAd(i.sema, i.ad), i.aciklama)],
  );
  return birlestir([
    ifade(satirlar.join('\n')),
    ...indexIfadeleriTablo,
    ...adaGore(triggerlar).flatMap(triggerIfadeleri),
    aciklamaIfadesi(t.tur === 'f' ? 'FOREIGN TABLE' : 'TABLE', nitelikli, t.aciklama),
    ...kolonlar.map((k) => aciklamaIfadesi('COLUMN', `${nitelikli}.${identSql(k.ad)}`, k.aciklama)),
    ...siraliKisitlar.map((k) => aciklamaIfadesi('CONSTRAINT', `${identSql(k.ad)} ON ${nitelikli}`, k.aciklama)),
  ]);
}

/** Materialized view: tanımı, ada göre index'leri ve açıklaması. */
export function matviewDdl({ sema, ad, tanim, aciklama }: ViewSatiri, indexler: readonly IndexSatiri[] = []): string {
  const nitelikli = nitelikliAd(sema, ad);
  return birlestir([
    ifade(`CREATE MATERIALIZED VIEW ${nitelikli} AS\n${tanim}`),
    ...adaGore(indexler).flatMap(indexIfadeleri),
    aciklamaIfadesi('MATERIALIZED VIEW', nitelikli, aciklama),
  ]);
}

/** Fonksiyon (window dahil) ve prosedür: `pg_get_functiondef` ve `obj_description`. */
export interface FonksiyonSatiri {
  tur: 'fonksiyon' | 'prosedur';
  sema: string;
  ad: string;
  /** `pg_get_function_identity_arguments`: açıklamanın imzası. */
  kimlikArgumanlari: string;
  tanim: string;
  aciklama: string | null;
}

export function fonksiyonDdl({ tur, sema, ad, kimlikArgumanlari, tanim, aciklama }: FonksiyonSatiri): string {
  const imza = `${nitelikliAd(sema, ad)}(${kimlikArgumanlari})`;
  return birlestir([ifade(tanim), aciklamaIfadesi(tur === 'prosedur' ? 'PROCEDURE' : 'FUNCTION', imza, aciklama)]);
}

/**
 * Aggregate: `pg_aggregate` alanları metin olarak (fonksiyonlar `regproc`, tip `format_type`, sıralama
 * operatörü `regoper`); boş alan `null`. Moving-aggregate ve paralel güvenlik alanları yazılmaz.
 */
export interface AggregateSatiri {
  sema: string;
  ad: string;
  kimlikArgumanlari: string;
  sfunc: string;
  stype: string;
  finalfunc: string | null;
  combinefunc: string | null;
  initcond: string | null;
  sortop: string | null;
  aciklama: string | null;
}

export function aggregateDdl(row: AggregateSatiri): string {
  const imza = `${nitelikliAd(row.sema, row.ad)}(${row.kimlikArgumanlari})`;
  const alanlar: [string, string | null][] = [
    ['SFUNC', row.sfunc],
    ['STYPE', row.stype],
    ['FINALFUNC', row.finalfunc],
    ['COMBINEFUNC', row.combinefunc],
    ['INITCOND', row.initcond === null ? null : sqlLiteral(row.initcond)],
    // `regoper` görünmeyen operatörü `şema.op` yazar; o biçim yalnızca `OPERATOR(…)` içinde geçerli.
    ['SORTOP', row.sortop?.includes('.') ? `OPERATOR(${row.sortop})` : row.sortop],
  ];
  const govde = alanlar
    .filter((a): a is [string, string] => a[1] !== null)
    .map(([ad, deger]) => `    ${ad} = ${deger}`)
    .join(',\n');
  return birlestir([ifade(`CREATE AGGREGATE ${imza} (\n${govde}\n)`), aciklamaIfadesi('AGGREGATE', imza, row.aciklama)]);
}

/**
 * Sequence: `pg_sequences` satırı (sayılar `bigint` olduğu için metin) ve `pg_depend`'deki sahip
 * kolon (`a`: serial / `OWNED BY`, `i`: identity; sahip tablo sequence'le aynı şemada).
 */
export interface SequenceSatiri {
  sema: string;
  ad: string;
  /** `format_type` metni: `smallint`, `integer`, `bigint`. */
  tip: string;
  artis: string;
  enKucuk: string;
  enBuyuk: string;
  baslangic: string;
  onbellek: string;
  dongu: boolean;
  sahipTablo: string | null;
  sahipKolon: string | null;
  identity: boolean;
  aciklama: string | null;
}

/**
 * Bütün seçenekler açıkça yazılır; mevcut değer yazılmaz. Identity sequence'i kolonun parçasıdır:
 * başta bunu söyleyen yorum vardır, `OWNED BY` satırı yoktur (metin tek başına çalıştırılmak için değil).
 */
export function sequenceDdl(s: SequenceSatiri): string {
  const nitelikli = nitelikliAd(s.sema, s.ad);
  const sahip = s.sahipTablo !== null && s.sahipKolon !== null ? { tablo: s.sahipTablo, kolon: s.sahipKolon } : null;
  const yorum =
    sahip && s.identity ? `-- ${identSql(sahip.tablo)}.${identSql(sahip.kolon)} identity kolonunun sequence'idir; tanımı kolonun parçasıdır.\n` : '';
  const create = ifade(
    [
      `${yorum}CREATE SEQUENCE ${nitelikli} AS ${s.tip}`,
      `  INCREMENT BY ${s.artis}`,
      `  MINVALUE ${s.enKucuk}`,
      `  MAXVALUE ${s.enBuyuk}`,
      `  START WITH ${s.baslangic}`,
      `  CACHE ${s.onbellek}`,
      s.dongu ? '  CYCLE' : '  NO CYCLE',
    ].join('\n'),
  );
  const ownedBy = sahip && !s.identity ? `ALTER SEQUENCE ${nitelikli} OWNED BY ${nitelikliAd(s.sema, sahip.tablo)}.${identSql(sahip.kolon)};` : null;
  return birlestir([create, ownedBy, aciklamaIfadesi('SEQUENCE', nitelikli, s.aciklama)]);
}
