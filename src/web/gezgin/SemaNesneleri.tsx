import type { KeyboardEvent } from 'react';
import { Folder, Layers, ListOrdered, Table2, View, Zap, type LucideIcon } from 'lucide-react';
import type { Connection } from '../../core/baglanti';
import {
  compactRowCount,
  schemaFolders,
  type ChildFolderKind,
  type ObjectMark,
  type SchemaChildFolder,
  type SchemaFolder,
  type SchemaFolderKind,
  type SchemaObject,
} from '../../core/gezgin';
import type { IndexConstraint, RelationKind } from '../../core/katalog';
import type { CatalogEntry } from '../katalog/kataloglar';
import type { MenuPosition } from '../ortak/Menu';
import { AcKapaOku } from '../ortak/ikonlar';
import { Yukleniyor } from '../ortak/Yukleniyor';
import { schemaFolderKeys, schemaKey } from './anahtarlar';

/** Tablonun (view'ın, materialized view'ın) altındaki bir index ya da trigger. */
export interface SchemaChildRef {
  sema: string;
  /** Index'in ya da trigger'ın ilişkisi. */
  iliski: string;
  tur: ChildFolderKind;
  ad: string;
}

interface Props {
  connection: Connection;
  database: string;
  schema: string;
  /** Veritabanının katalogu; henüz istenmediyse `undefined`. */
  entry: CatalogEntry | undefined;
  /** Arama: düğüm görünüyor mu, düğümün altı süzülmeden mi gösteriliyor. */
  shown: (key: string) => boolean;
  unfiltered: (key: string) => boolean;
  /** Ağacın aç/kapa durumu (arama açtıkları dahil). */
  isOpen: (key: string) => boolean;
  toggle: (key: string, next?: boolean) => void;
  onOpenTable: (connection: Connection, database: string, schema: string, table: string) => void;
  onTableMenu: (connection: Connection, database: string, schema: string, table: string, at: MenuPosition, kind?: RelationKind) => void;
  /** Index ya da trigger satırına sağ tık (Adı kopyala). */
  onChildMenu: (connection: Connection, database: string, child: SchemaChildRef, at: MenuPosition) => void;
}

/** Klasör türü başına nesne ikonu ve listenin erişilebilir adı (`public tabloları`). */
const FOLDER_VIEW: Record<SchemaFolderKind, { icon: LucideIcon; liste: string }> = {
  tablolar: { icon: Table2, liste: 'tabloları' },
  gorunumler: { icon: View, liste: 'görünümleri' },
  matviewler: { icon: Layers, liste: "materialized view'ları" },
};

/** Tablonun altındaki klasör türü başına ikon ve listenin erişilebilir adı (`musteri index'leri`). */
const CHILD_VIEW: Record<ChildFolderKind, { icon: LucideIcon; liste: string }> = {
  indexler: { icon: ListOrdered, liste: "index'leri" },
  triggerlar: { icon: Zap, liste: "trigger'ları" },
};

const MARK_TEXT: Record<ObjectMark | IndexConstraint, { metin: string; aciklama: string }> = {
  bolumlu: { metin: 'bölümlü', aciklama: 'Bölümlü tablo' },
  foreign: { metin: 'foreign', aciklama: 'Foreign tablo' },
  pk: { metin: 'PK', aciklama: 'Birincil anahtarın index’i' },
  unique: { metin: 'unique', aciklama: 'Unique constraint’in index’i' },
};

function Mark({ of }: { of: ObjectMark | IndexConstraint | null }) {
  if (!of) return null;
  return (
    <>
      {' '}
      <span className="nesne-isareti" title={MARK_TEXT[of].aciklama}>
        {MARK_TEXT[of].metin}
      </span>
    </>
  );
}

/** Satırda → açar, ← kapatır. */
const arrowToggle = (toggle: (next: boolean) => void) => (e: KeyboardEvent) => {
  if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
  e.preventDefault();
  toggle(e.key === 'ArrowRight');
};

/**
 * Açık şemanın altı: katalogdaki Şema nesneleri türlerine göre sayılı klasörlerde (boş klasör yok).
 * Klasörler kapalı başlar; ←/→ kapatıp açar. Tablo, view ve materialized view'a tıklamak Tablo
 * sekmesini açar. Tablo ve materialized view (view yalnızca trigger'ı varsa) başındaki okla ya da
 * satırda ←/→ ile genişler; altında Index'ler ve Trigger'lar klasörleri.
 */
export function SemaNesneleri(props: Props) {
  const { connection, database, schema, entry, shown, unfiltered, isOpen, toggle } = props;
  const folders = entry?.katalog ? schemaFolders(entry.katalog, schema) : [];
  const keys = schemaFolderKeys(connection.id, database, schema);
  const schemaFull = unfiltered(schemaKey(connection.id, database, schema));

  const childFolder = (f: SchemaFolder, n: SchemaObject, c: SchemaChildFolder, parentFull: boolean) => {
    const key = keys.childFolder(f, n, c);
    const expanded = isOpen(key);
    const full = parentFull || unfiltered(key);
    const { icon: Icon, liste } = CHILD_VIEW[c.tur];
    return (
      <li key={c.tur}>
        <button
          type="button"
          className="nesne-klasoru"
          aria-expanded={expanded}
          onClick={() => toggle(key)}
          onKeyDown={arrowToggle((next) => toggle(key, next))}
        >
          <span className="agac-oku" aria-hidden="true">
            <AcKapaOku acik={expanded} />
          </span>
          <Folder aria-hidden="true" className="klasor-ikonu" />
          {c.baslik} <span className="sayi">{c.sayi}</span>
        </button>
        {expanded && (
          <ul aria-label={`${n.ad} ${liste}`} className="agac-tablolari">
            {c.nesneler
              .filter((i) => full || shown(keys.child(f, n, c, i)))
              .map((i) => (
                <li key={i.ad}>
                  <button
                    type="button"
                    className="tablo-adi"
                    title={i.ad}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.currentTarget.focus();
                      props.onChildMenu(connection, database, { sema: schema, iliski: n.ad, tur: c.tur, ad: i.ad }, { x: e.clientX, y: e.clientY });
                    }}
                  >
                    <span className="tablo-ikonu" aria-hidden="true">
                      <Icon />
                    </span>
                    {i.ad}
                    <Mark of={i.isaret} />
                  </button>
                </li>
              ))}
          </ul>
        )}
      </li>
    );
  };

  const object = (f: SchemaFolder, n: SchemaObject, Icon: LucideIcon, parentFull: boolean) => {
    const key = keys.object(f, n);
    const expanded = n.cocuklar !== undefined && isOpen(key);
    const full = parentFull || unfiltered(key);
    return (
      <li key={n.ad} className={n.cocuklar ? 'genisleyen-nesne' : undefined}>
        {n.cocuklar && (
          // Fareyle genişletme; klavyede satırın ←/→'ı aynı işi görür, ok sekme sırasında yok.
          <button type="button" className="nesne-oku" tabIndex={-1} aria-label={`${n.ad} içeriği`} aria-expanded={expanded} onClick={() => toggle(key)}>
            <AcKapaOku acik={expanded} />
          </button>
        )}
        <button
          type="button"
          className="tablo-adi"
          title={`${schema}.${n.ad}`}
          onClick={() => props.onOpenTable(connection, database, schema, n.ad)}
          onKeyDown={n.cocuklar ? arrowToggle((next) => toggle(key, next)) : undefined}
          onContextMenu={(e) => {
            e.preventDefault();
            // Menüden açılan pencere kapanınca odak bu satıra döner.
            e.currentTarget.focus();
            props.onTableMenu(connection, database, schema, n.ad, { x: e.clientX, y: e.clientY }, n.iliski.tur);
          }}
        >
          <span className="tablo-ikonu" aria-hidden="true">
            <Icon />
          </span>
          {n.ad}
          <Mark of={n.isaret} />
          <span className="tablo-sayisi" aria-hidden="true">
            {compactRowCount(n.iliski.reltuples)}
          </span>
        </button>
        {expanded && (
          <ul aria-label={`${n.ad} içeriği`} className="agac-klasorleri">
            {n.cocuklar!.filter((c) => full || shown(keys.childFolder(f, n, c))).map((c) => childFolder(f, n, c, full))}
          </ul>
        )}
      </li>
    );
  };

  return (
    <>
      {entry?.durum === 'hata' && <p className="uyari-metni kucuk agac-notu">Tablolar okunamadı: {entry.hata}</p>}
      {!entry?.katalog && entry?.durum !== 'hata' && (
        <p className="soluk kucuk agac-notu">
          <Yukleniyor>Tablolar yükleniyor…</Yukleniyor>
        </p>
      )}
      {entry?.katalog && folders.length === 0 && <p className="soluk kucuk agac-notu">Bu şemada nesne yok.</p>}
      {folders.length > 0 && (
        <ul aria-label={`${schema} nesneleri`} className="agac-klasorleri">
          {folders
            .filter((f) => schemaFull || shown(keys.folder(f)))
            .map((f) => {
              const key = keys.folder(f);
              const expanded = isOpen(key);
              const full = schemaFull || unfiltered(key);
              const { icon: Icon, liste } = FOLDER_VIEW[f.tur];
              return (
                <li key={f.tur}>
                  <button
                    type="button"
                    className="nesne-klasoru"
                    aria-expanded={expanded}
                    onClick={() => toggle(key)}
                    onKeyDown={arrowToggle((next) => toggle(key, next))}
                  >
                    <span className="agac-oku" aria-hidden="true">
                      <AcKapaOku acik={expanded} />
                    </span>
                    <Folder aria-hidden="true" className="klasor-ikonu" />
                    {f.baslik} <span className="sayi">{f.sayi}</span>
                  </button>
                  {expanded && (
                    <ul aria-label={`${schema} ${liste}`} className="agac-tablolari">
                      {f.nesneler.filter((n) => full || shown(keys.object(f, n))).map((n) => object(f, n, Icon, full))}
                    </ul>
                  )}
                </li>
              );
            })}
        </ul>
      )}
    </>
  );
}
