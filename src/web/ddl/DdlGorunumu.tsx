import { EditorState } from '@codemirror/state';
import { EditorView, lineNumbers } from '@codemirror/view';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Connection } from '../../core/baglanti';
import { NESNE_YOK, type DdlIstegi, type DdlTuru } from '../../core/ddl';
import { ApiError, useApi } from '../api/client';
import { Diyalog } from '../ortak/Diyalog';
import { Dugme } from '../ortak/Dugme';
import { OrtamRozeti } from '../ortak/Rozet';
import { Yukleniyor } from '../ortak/Yukleniyor';
import { sqlRenklendirme } from '../ortak/sozdizimi';
import { editorTemelleri } from '../script/editor-temelleri';
import { sqlDili } from '../script/tamamlama';

/** Başlıktaki nesne türü. */
const TUR_ADI: Record<DdlTuru, string> = {
  tablo: 'Tablo',
  gorunum: 'Görünüm',
  matview: 'Materialized view',
  fonksiyon: 'Fonksiyon',
  prosedur: 'Prosedür',
  aggregate: 'Aggregate',
  sequence: 'Sequence',
  index: 'Index',
  trigger: 'Trigger',
};

type Durum = { tur: 'yukleniyor' } | { tur: 'metin'; ddl: string } | { tur: 'hata'; mesaj: string } | { tur: 'yok' };

interface Props {
  connection: Connection;
  database: string;
  istek: DdlIstegi;
  onClose: () => void;
  /** Metni nesnenin hedefinde yeni konsol sekmesinde açar (pencere kapanır). */
  onOpenConsole: (ddl: string) => void;
  onCopy: (ddl: string) => void;
  /** Hedefin katalogunu yeniden okur ("Katalogu yenile"). */
  onRefreshCatalog: () => Promise<unknown>;
  /** Hedef şifre istedi ya da reddetti: şifre verilirse `true` (istek yeniden denenir). */
  onPasswordNeeded: (connection: Connection, err: unknown) => Promise<boolean>;
}

/**
 * DDL görünümü: nesnenin tanımı salt okunur, SQL renklendirmeli bir editörde. Başlıkta tür,
 * `şema.ad`, hedef ve ortam rozeti. Okuma pencere açılınca bir kez yapılır; nesne artık yoksa
 * "Katalogu yenile" katalogu yeniler ve metni yeniden ister (pencere açık kalır).
 */
export function DdlGorunumu({ connection, database, istek, onClose, onOpenConsole, onCopy, onRefreshCatalog, onPasswordNeeded }: Props) {
  const api = useApi();
  const [durum, setDurum] = useState<Durum>({ tur: 'yukleniyor' });
  const [yenileniyor, setYenileniyor] = useState(false);
  const canli = useRef(true);

  const oku = useCallback(async (): Promise<void> => {
    setDurum({ tur: 'yukleniyor' });
    try {
      const { ddl } = await api.readDdl(connection.id, database, istek);
      if (canli.current) setDurum({ tur: 'metin', ddl });
    } catch (err) {
      if (!canli.current) return;
      if (err instanceof ApiError && err.status === 404 && err.body?.hata === NESNE_YOK) return setDurum({ tur: 'yok' });
      if (await onPasswordNeeded(connection, err)) return oku();
      if (canli.current) setDurum({ tur: 'hata', mesaj: err instanceof ApiError && err.body?.hata ? err.body.hata : 'Tezgah sunucusuna ulaşılamıyor.' });
    }
    // Pencere tek bir nesne için açılır (istek değişmez); okuma bir kez kurulur.
  }, []);

  useEffect(() => {
    canli.current = true;
    void oku();
    return () => {
      canli.current = false;
    };
  }, [oku]);

  async function yenile() {
    setYenileniyor(true);
    try {
      await onRefreshCatalog();
    } catch {
      // Katalog hatası gezginde görünür; metin yine istenir.
    }
    if (!canli.current) return;
    setYenileniyor(false);
    await oku();
  }

  // Aşırı yüklemeler kimlik argümanlarıyla ayrılır.
  const ad = `${istek.sema}.${istek.ad}${istek.argumanlar === undefined ? '' : `(${istek.argumanlar})`}`;
  const metin = durum.tur === 'metin' ? durum.ddl : null;
  return (
    <Diyalog
      className="ddl-gorunumu"
      etiket={`${TUR_ADI[istek.tur]} ${ad} DDL'i`}
      baslik={
        <>
          <span className="ddl-turu">{TUR_ADI[istek.tur]}</span> {ad}{' '}
          <span className="ddl-hedefi soluk">
            {connection.name} / {database}
          </span>
          {connection.envTag && (
            <>
              {' '}
              <OrtamRozeti etiket={connection.envTag} renk={connection.color} />
            </>
          )}
        </>
      }
      onClose={onClose}
      dugmeler={
        <>
          <Dugme disabled={metin === null} onClick={() => metin !== null && onCopy(metin)}>
            Kopyala
          </Dugme>
          <Dugme tur="birincil" disabled={metin === null} onClick={() => metin !== null && onOpenConsole(metin)}>
            Yeni konsolda aç
          </Dugme>
        </>
      }
    >
      {durum.tur === 'yukleniyor' && (
        <p className="soluk ddl-notu">
          <Yukleniyor>DDL okunuyor…</Yukleniyor>
        </p>
      )}
      {durum.tur === 'hata' && (
        <p role="alert" className="uyari-metni ddl-notu">
          {durum.mesaj}
        </p>
      )}
      {durum.tur === 'yok' && (
        <div className="ddl-notu">
          <p role="alert" className="uyari-metni">
            Bu nesne artık yok; katalog yenilenebilir.
          </p>
          <Dugme boyut="kucuk" disabled={yenileniyor} onClick={() => void yenile()}>
            {yenileniyor ? 'Yenileniyor…' : 'Katalogu yenile'}
          </Dugme>
        </div>
      )}
      {metin !== null && <SaltOkunurSql metin={metin} etiket={`${ad} DDL metni`} />}
    </Diyalog>
  );
}

/** Salt okunur SQL editörü: script editörünün renklendirmesi, teması ve araması; düzenlenemez. */
function SaltOkunurSql({ metin, etiket }: { metin: string; etiket: string }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const view = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: metin,
        extensions: [
          lineNumbers(),
          editorTemelleri,
          sqlRenklendirme,
          sqlDili(null),
          EditorState.readOnly.of(true),
          EditorView.contentAttributes.of({ 'aria-label': etiket }),
        ],
      }),
    });
    return () => view.destroy();
  }, [metin, etiket]);
  return <div ref={host} className="script-editoru ddl-editoru" />;
}
