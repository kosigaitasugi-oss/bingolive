import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { Maximize2 } from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useState } from "react";

export function useQrDataUrl(text: string | null, width = 640) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!text) return;
    let cancelled = false;
    QRCode.toDataURL(text, {
      width,
      margin: 1,
      errorCorrectionLevel: "M",
      color: { dark: "#0b1020", light: "#ffffff" },
    })
      .then(data => {
        if (!cancelled) setUrl(data);
      })
      .catch(() => setUrl(null));
    return () => {
      cancelled = true;
    };
  }, [text, width]);
  return url;
}

type QrTicketProps = {
  url: string;
  code: string;
  className?: string;
};

/** 参加者用 QR コードのチケット。クリックで全画面拡大。 */
export function QrTicket({ url, code, className }: QrTicketProps) {
  const qr = useQrDataUrl(url, 720);
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          "group relative block w-full rounded-3xl bg-white p-4 text-left shadow-[0_20px_60px_-20px_rgba(255,46,147,0.55)] transition-transform active:scale-[0.98]",
          className
        )}
        aria-label="QRコードを拡大表示"
      >
        <div className="flex items-center justify-between px-1 pb-2">
          <span className="font-round text-sm font-bold text-stage">スマホで読み取って参加</span>
          <span className="flex items-center gap-1 text-xs font-bold text-stage/60">
            <Maximize2 className="h-3.5 w-3.5" /> 拡大
          </span>
        </div>
        <div className="relative aspect-square w-full overflow-hidden rounded-2xl bg-white">
          {qr ? (
            <img src={qr} alt="参加用QRコード" className="h-full w-full object-contain" />
          ) : (
            <div className="h-full w-full animate-pulse bg-slate-100" />
          )}
        </div>
        <div className="mt-3 flex items-center justify-center gap-2 rounded-xl bg-stage px-3 py-2">
          <span className="text-xs text-white/60">コード</span>
          <span className="font-display text-2xl tracking-[0.2em] text-white">{code}</span>
        </div>
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          className="flex h-[100dvh] w-[100dvw] max-w-none flex-col items-center justify-center gap-6 rounded-none border-0 bg-white p-6 sm:max-w-none"
          onClick={() => setOpen(false)}
        >
          <DialogTitle className="sr-only">参加用QRコード</DialogTitle>
          {qr && <img src={qr} alt="参加用QRコード 拡大" className="max-h-[72vh] w-auto max-w-[92vw] object-contain" />}
          <div className="text-center">
            <div className="text-sm text-slate-500">カメラで読み取って、名前とカードを選ぼう</div>
            <div className="font-display mt-2 text-3xl tracking-[0.3em] text-stage">{code}</div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
