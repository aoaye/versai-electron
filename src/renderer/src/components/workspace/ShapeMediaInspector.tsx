import type {
  BoxStyle,
  FocalPoint,
  ImageCrop,
  NativeElement,
  NativeImageElement,
  NativeShapeElement,
  NativeVideoElement
} from '@shared/slideDocuments'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Checkbox } from '@/components/ui'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui'

export interface ShapeMediaInspectorProps {
  element: NativeElement | null
  onChange: (element: NativeElement) => void
  onRelink?: () => void
  disabled?: boolean
}

function BoxStyleFields({
  boxStyle,
  disabled,
  onChange
}: {
  boxStyle?: BoxStyle
  disabled?: boolean
  onChange: (boxStyle: BoxStyle) => void
}): React.JSX.Element {
  const patch = (partial: Partial<BoxStyle>): void => {
    onChange({ ...boxStyle, ...partial })
  }
  return (
    <div className="grid grid-cols-2 gap-2xs">
      <label className="flex flex-col gap-3xs text-[10px] text-text-secondary">
        Fill
        {/* eslint-disable-next-line no-restricted-syntax -- native color input */}
        <input
          type="color"
          disabled={disabled}
          value={boxStyle?.backgroundColor?.startsWith('#') ? boxStyle.backgroundColor : '#ffffff'}
          onChange={(e) => patch({ backgroundColor: e.target.value })}
          className="h-7 w-full cursor-pointer rounded border border-border bg-transparent p-0"
        />
      </label>
      <label className="flex flex-col gap-3xs text-[10px] text-text-secondary">
        Opacity
        <Input
          type="number"
          min={0}
          max={1}
          step={0.05}
          disabled={disabled}
          value={boxStyle?.opacity ?? 1}
          onChange={(e) => patch({ opacity: Number(e.target.value) })}
          className="h-7 rounded border border-border bg-background-elevated px-1 text-[11px]"
        />
      </label>
      <label className="flex flex-col gap-3xs text-[10px] text-text-secondary">
        Radius
        <Input
          type="number"
          min={0}
          disabled={disabled}
          value={boxStyle?.borderRadius ?? 0}
          onChange={(e) => patch({ borderRadius: Number(e.target.value) })}
          className="h-7 rounded border border-border bg-background-elevated px-1 text-[11px]"
        />
      </label>
      <label className="flex flex-col gap-3xs text-[10px] text-text-secondary">
        Border
        <Input
          type="number"
          min={0}
          disabled={disabled}
          value={boxStyle?.borderWidth ?? 0}
          onChange={(e) => patch({ borderWidth: Number(e.target.value) })}
          className="h-7 rounded border border-border bg-background-elevated px-1 text-[11px]"
        />
      </label>
      <label className="flex flex-col gap-3xs text-[10px] text-text-secondary col-span-2">
        Border color
        {/* eslint-disable-next-line no-restricted-syntax -- native color input */}
        <input
          type="color"
          disabled={disabled}
          value={boxStyle?.borderColor?.startsWith('#') ? boxStyle.borderColor : '#ffffff'}
          onChange={(e) => patch({ borderColor: e.target.value })}
          className="h-7 w-full cursor-pointer rounded border border-border bg-transparent p-0"
        />
      </label>
    </div>
  )
}

/**
 * Property inspector for shape / image / video elements (VRS-157).
 * Reuses BoxStyle fields for shapes.
 */
export function ShapeMediaInspector({
  element,
  onChange,
  onRelink,
  disabled = false
}: ShapeMediaInspectorProps): React.JSX.Element | null {
  if (!element) return null
  if (element.kind === 'richText') return null

  if (element.kind === 'shape') {
    const shape = element as NativeShapeElement
    return (
      <div className="flex flex-col gap-2xs" data-testid="shape-media-inspector" data-kind="shape">
        <label className="text-[10px] font-bold uppercase text-text-secondary">
          Shape ({shape.shapeType})
        </label>
        <BoxStyleFields
          boxStyle={shape.boxStyle}
          disabled={disabled}
          onChange={(boxStyle) => onChange({ ...shape, boxStyle })}
        />
      </div>
    )
  }

  if (element.kind === 'image') {
    const image = element as NativeImageElement
    const crop: ImageCrop = image.crop ?? { x: 0, y: 0, w: 1, h: 1 }
    const focal: FocalPoint = image.focalPoint ?? { x: 0.5, y: 0.5 }
    return (
      <div className="flex flex-col gap-2xs" data-testid="shape-media-inspector" data-kind="image">
        <label className="text-[10px] font-bold uppercase text-text-secondary">Image</label>
        <p className="truncate text-[10px] text-text-secondary" title={image.asset.path}>
          {image.asset.path || '(no path)'}
        </p>
        {onRelink ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={disabled}
            className="h-7 text-[10px]"
            data-testid="inspector-relink"
            onClick={onRelink}
          >
            Relink asset
          </Button>
        ) : null}
        <label className="flex flex-col gap-3xs text-[10px] text-text-secondary">
          Fit
          <Select
            disabled={disabled}
            value={image.objectFit ?? 'contain'}
            onValueChange={(value) =>
              onChange({
                ...image,
                objectFit: value as NativeImageElement['objectFit']
              })
            }
          >
            <SelectTrigger className="h-7 text-[11px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="contain">Contain</SelectItem>
              <SelectItem value="cover">Cover</SelectItem>
              <SelectItem value="fill">Fill</SelectItem>
            </SelectContent>
          </Select>
        </label>
        <label className="text-[10px] font-bold uppercase text-text-secondary">Crop (0–1)</label>
        <div className="grid grid-cols-4 gap-2xs">
          {(['x', 'y', 'w', 'h'] as const).map((key) => (
            <label key={key} className="flex flex-col gap-3xs text-[10px] text-text-secondary">
              {key}
              <Input
                type="number"
                min={0}
                max={1}
                step={0.01}
                disabled={disabled}
                value={crop[key]}
                onChange={(e) =>
                  onChange({
                    ...image,
                    crop: { ...crop, [key]: Number(e.target.value) }
                  })
                }
                className="h-7 rounded border border-border bg-background-elevated px-1 text-[11px]"
              />
            </label>
          ))}
        </div>
        <label className="text-[10px] font-bold uppercase text-text-secondary">Focal</label>
        <div className="grid grid-cols-2 gap-2xs">
          {(['x', 'y'] as const).map((key) => (
            <label key={key} className="flex flex-col gap-3xs text-[10px] text-text-secondary">
              {key}
              <Input
                type="number"
                min={0}
                max={1}
                step={0.01}
                disabled={disabled}
                value={focal[key]}
                onChange={(e) =>
                  onChange({
                    ...image,
                    focalPoint: { ...focal, [key]: Number(e.target.value) }
                  })
                }
                className="h-7 rounded border border-border bg-background-elevated px-1 text-[11px]"
              />
            </label>
          ))}
        </div>
      </div>
    )
  }

  if (element.kind === 'video') {
    const video = element as NativeVideoElement
    return (
      <div className="flex flex-col gap-2xs" data-testid="shape-media-inspector" data-kind="video">
        <label className="text-[10px] font-bold uppercase text-text-secondary">Video</label>
        <p className="truncate text-[10px] text-text-secondary" title={video.asset.path}>
          {video.asset.path || '(no path)'}
        </p>
        {onRelink ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={disabled}
            className="h-7 text-[10px]"
            data-testid="inspector-relink"
            onClick={onRelink}
          >
            Relink asset
          </Button>
        ) : null}
        <label className="flex items-center gap-2xs text-[10px] text-text-secondary">
          <Checkbox
            disabled={disabled}
            checked={video.muted !== false}
            onCheckedChange={(checked) => onChange({ ...video, muted: checked === true })}
            className="h-3.5 w-3.5"
          />
          Muted (editor always non-playing)
        </label>
        <label className="flex items-center gap-2xs text-[10px] text-text-secondary">
          <Checkbox
            disabled={disabled}
            checked={video.loop === true}
            onCheckedChange={(checked) =>
              onChange({ ...video, loop: checked === true ? true : undefined })
            }
            className="h-3.5 w-3.5"
          />
          Loop
        </label>
        <label className="flex flex-col gap-3xs text-[10px] text-text-secondary">
          Poster path
          <Input
            type="text"
            disabled={disabled}
            value={video.poster?.path ?? ''}
            onChange={(e) => {
              const path = e.target.value.trim()
              onChange({
                ...video,
                poster: path ? { kind: 'path', path } : undefined
              })
            }}
            className="h-7 rounded border border-border bg-background-elevated px-1 text-[11px]"
          />
        </label>
      </div>
    )
  }

  return null
}
