import {
  STICKER_KIND_LABEL,
  STICKER_KINDS,
  addStickerElement,
  getDefaultStickerDesign,
  isTextKind,
  resolveStickerSize,
  resolveTextStyle,
  setStickerPage,
  stickerElementLabel,
  stickerGraphicValue,
  updateStickerElement,
  removeStickerElement,
  type StickerDesign,
  type StickerElementKind,
  type StickerPreviewValues,
} from './sticker-design.js';
import { LabelDesigner } from './label-designer.js';

export function QrStickerDesigner({
  design,
  onChange,
  preview,
}: {
  design: StickerDesign;
  onChange: (next: StickerDesign) => void;
  preview: StickerPreviewValues;
}) {
  return (
    <LabelDesigner
      design={design}
      onChange={onChange}
      kinds={STICKER_KINDS}
      kindLabel={STICKER_KIND_LABEL}
      previewText={(element) =>
        stickerElementLabel(element.kind as StickerElementKind, preview, element)
      }
      graphicValue={stickerGraphicValue(preview)}
      isTextKind={(kind) => isTextKind(kind as StickerElementKind)}
      getDefault={() => getDefaultStickerDesign()}
      setPage={(current, size) => setStickerPage(current, size)}
      addElement={(current, kind, position) =>
        addStickerElement(current, kind as StickerElementKind, position)
      }
      updateElement={updateStickerElement}
      removeElement={removeStickerElement}
      resolveSize={resolveStickerSize}
      resolveTextStyle={(element) => resolveTextStyle(element as StickerDesign['elements'][number])}
      disabledMessage=""
      toolbarLabel="Sticker fields"
    />
  );
}

export type { StickerDesign, StickerPreviewValues };
