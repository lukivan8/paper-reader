import { Drawer } from '@base-ui/react/drawer';
import type { ReactNode } from 'react';

export const SNAPS = [0.42, 0.72, 1];
export type Snap = number;

/** Pixels of the viewport the sheet covers at a snap point. */
export function sheetHeight(snap: Snap) {
  const vh = window.innerHeight;
  return snap >= 1 ? vh - 44 : Math.round(vh * snap);
}

/**
 * Non-modal bottom sheet: no scrim, the paper behind stays scrollable and
 * selectable. Dragging is limited to the header so scrolling an answer can
 * never dismiss it.
 */
export function Sheet(props: {
  open: boolean;
  snap: Snap;
  onSnap: (s: Snap) => void;
  onClose: () => void;
  label: string;
  children: ReactNode;
}) {
  return (
    <Drawer.Root
      open={props.open}
      onOpenChange={(open) => {
        if (!open) props.onClose();
      }}
      modal={false}
      disablePointerDismissal
      snapPoints={SNAPS}
      snapPoint={props.snap}
      onSnapPointChange={(s) => {
        if (typeof s === 'number') props.onSnap(s);
      }}
    >
      <Drawer.Portal>
        <Drawer.Viewport className="pointer-events-none fixed inset-0 z-40 flex items-end justify-center">
          <Drawer.Popup
            initialFocus={false}
            finalFocus={false}
            aria-label={props.label}
            className="sheet pointer-events-auto relative flex w-full max-w-3xl flex-col rounded-t-3xl border border-b-0 border-line bg-raised text-ink shadow-[0_-12px_40px_rgb(0_0_0/0.14)] outline-none"
          >
            {props.children}
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

export function SheetHeader({ children }: { children?: ReactNode }) {
  return (
    <div className="relative shrink-0 touch-none px-4 pt-5 pb-3 select-none">
      <div className="absolute top-2 left-1/2 h-1 w-10 -translate-x-1/2 rounded-full bg-line" />
      {children}
    </div>
  );
}

export function SheetBody({ children, bodyRef }: { children: ReactNode; bodyRef?: React.Ref<HTMLDivElement> }) {
  return (
    <Drawer.Content
      ref={bodyRef}
      data-base-ui-swipe-ignore
      className="min-h-0 flex-1 touch-auto overflow-y-auto overscroll-contain px-4 pb-4"
    >
      {children}
    </Drawer.Content>
  );
}

export function SheetFooter({ children }: { children: ReactNode }) {
  return (
    <div className="shrink-0 border-t border-line px-3 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))]">
      {children}
    </div>
  );
}

export function IconButton(
  props: React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string; tone?: 'plain' | 'danger' | 'ok' },
) {
  const { label, tone = 'plain', className = '', ...rest } = props;
  const tones = { plain: 'text-muted', danger: 'text-red-500', ok: 'text-drill' };
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      {...rest}
      className={`grid size-11 shrink-0 place-items-center rounded-full transition-colors active:bg-line/60 disabled:opacity-40 ${tones[tone]} ${className}`}
    />
  );
}
