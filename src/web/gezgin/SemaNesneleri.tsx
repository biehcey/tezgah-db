import type { KeyboardEvent } from 'react';
import { Folder, Layers, ListOrdered, Table2, View, type LucideIcon } from 'lucide-react';
import type { Connection } from '../../core/baglanti';
import { compactRowCount, schemaFolders, type ObjectMark, type SchemaFolderKind } from '../../core/gezgin';
import type { DdlIstegi } from '../../core/ddl';
import type { RelationKind } from '../../core/katalog';
import type { CatalogEntry } from '../katalog/kataloglar';
import type { MenuPosition } from '../ortak/Menu';
import { AcKapaOku } from '../ortak/ikonlar';
import { Yukleniyor } from '../ortak/Yukleniyor';
import { schemaFolderKeys, schemaKey } from './anahtarlar';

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
  onSequenceMenu: (connection: Connection, database: string, schema: string, sequence: string, at: MenuPosition) => void;
  onShowDdl: (connection: Connection, database: string, istek: DdlIstegi, opener: Element | null) => void;
}

/** Klasör türü başına nesne ikonu ve listenin erişilebilir adı (`public tabloları`). */
const FOLDER_VIEW: Record<SchemaFolderKind, { icon: LucideIcon; liste: string }> = {
  tablolar: { icon: Table2, liste: 'tabloları' },
  gorunumler: { icon: View, liste: 'görünümleri' },
  matviewler: { icon: Layers, liste: "materialized view'ları" },
  sequenceler: { icon: ListOrdered, liste: "sequence'leri" },
};

const MARK_TEXT: Record<ObjectMark, { metin: string; aciklama: string }> = {
  bolumlu: { metin: 'bölümlü', aciklama: 'Bölümlü tablo' },
  foreign: { metin: 'foreign', aciklama: 'Foreign tablo' },
};

/**
 * Açık şemanın altı: katalogdaki Şema nesneleri türlerine göre sayılı klasörlerde (boş klasör yok).
 * Klasörler kapalı başlar; ←/→ kapatıp açar. Tablo, view ve materialized view'a tıklamak Tablo
 * sekmesini açar; sequence'e tıklamak DDL görünümünü açar. Sequence'in yanında bağlı olduğu `tablo.kolon` soluk yazar.
 */
export function SemaNesneleri(props: Props) {
  const { connection, database, schema, entry, shown, unfiltered, isOpen, toggle } = props;
  const folders = entry?.katalog ? schemaFolders(entry.katalog, schema) : [];
  const keys = schemaFolderKeys(connection.id, database, schema);
  const schemaFull = unfiltered(schemaKey(connection.id, database, schema));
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
              const onKeyDown = (e: KeyboardEvent) => {
                if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
                e.preventDefault();
                toggle(key, e.key === 'ArrowRight');
              };
              return (
                <li key={f.tur}>
                  <button type="button" className="nesne-klasoru" aria-expanded={expanded} onClick={() => toggle(key)} onKeyDown={onKeyDown}>
                    <span className="agac-oku" aria-hidden="true">
                      <AcKapaOku acik={expanded} />
                    </span>
                    <Folder aria-hidden="true" className="klasor-ikonu" />
                    {f.baslik} <span className="sayi">{f.sayi}</span>
                  </button>
                  {expanded && (
                    <ul aria-label={`${schema} ${liste}`} className="agac-tablolari">
                      {f.nesneler
                        .filter((n) => full || shown(keys.object(f, n)))
                        .map((n) =>
                          'sequence' in n ? (
                            <li key={n.ad}>
                              <button
                                type="button"
                                className="tablo-adi"
                                title={`${schema}.${n.ad}`}
                                onClick={(e) => props.onShowDdl(connection, database, { tur: 'sequence', sema: schema, ad: n.ad }, e.currentTarget)}
                                onContextMenu={(e) => {
                                  e.preventDefault();
                                  e.currentTarget.focus();
                                  props.onSequenceMenu(connection, database, schema, n.ad, { x: e.clientX, y: e.clientY });
                                }}
                              >
                                <span className="tablo-ikonu" aria-hidden="true">
                                  <Icon />
                                </span>
                                {n.ad}
                                {n.sahipEtiketi && (
                                  <>
                                    {' '}
                                    <span className="nesne-isareti" title={n.sequence.sahip?.identity ? 'Identity kolonunun sequence’i' : 'Kolona bağlı (OWNED BY)'}>
                                      {n.sahipEtiketi}
                                    </span>
                                  </>
                                )}
                              </button>
                            </li>
                          ) : (
                            <li key={n.ad}>
                              <button
                                type="button"
                                className="tablo-adi"
                                title={`${schema}.${n.ad}`}
                                onClick={() => props.onOpenTable(connection, database, schema, n.ad)}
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
                                {n.isaret && (
                                  <>
                                    {' '}
                                    <span className="nesne-isareti" title={MARK_TEXT[n.isaret].aciklama}>
                                      {MARK_TEXT[n.isaret].metin}
                                    </span>
                                  </>
                                )}
                                <span className="tablo-sayisi" aria-hidden="true">
                                  {compactRowCount(n.iliski.reltuples)}
                                </span>
                              </button>
                            </li>
                          ),
                        )}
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
