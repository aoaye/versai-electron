import { createPortal } from 'react-dom'
import { useMemo } from 'react'
import { type SnapGuide } from '@shared/designCanvas'
import {
  regionToTransform,
  type DisplayTemplate,
  type DisplayTemplateRegion,
  type TemplateEdges
} from '@shared/displayTemplates'
import type { Transform } from '@shared/slideDocuments'
import { InteractiveBoxCanvas, type InteractiveBoxItem } from '../designCanvas/InteractiveBoxCanvas'
import { useCanvasElementSelection } from '../designCanvas/useCanvasElementSelection'
import { RegionGeometryInspector } from './RegionGeometryInspector'

export interface DisplayRegionCanvasProps {
  inspectorHost?: HTMLDivElement | null
  template: DisplayTemplate
  onCommitTransforms: (transforms: ReadonlyMap<string, Transform>) => void
  onChangePadding?: (regionId: string, padding: TemplateEdges) => void
  onChangeAlign?: (
    regionId: string,
    patch: {
      horizontalAlign?: DisplayTemplateRegion['horizontalAlign']
      verticalAlign?: DisplayTemplateRegion['verticalAlign']
    }
  ) => void
  guides?: readonly SnapGuide[]
  className?: string
  selectionRef?: React.MutableRefObject<ReturnType<typeof useCanvasElementSelection> | null>
  gestureCancelRef?: React.MutableRefObject<(() => void) | null>
  onSelectionChange?: (selectedIds: string[], primaryId: string | null) => void
  externalSelectionIds?: readonly string[] | null
  snapEnabled?: boolean
  onSnapEnabledChange?: (enabled: boolean) => void
  readOnly?: boolean
}

type RegionBoxItem = InteractiveBoxItem & { region: DisplayTemplateRegion }

function regionLabel(region: DisplayTemplateRegion): string {
  return `${region.role} (${region.id})`
}

function backgroundCss(template: DisplayTemplate): string {
  const bg = template.background
  if (bg.mode === 'custom') return bg.color
  if (bg.mode === 'black') return '#000000'
  if (bg.mode === 'green') return '#00ff00'
  if (bg.mode === 'transparent' || bg.mode === 'none') return 'transparent'
  return '#111827'
}

/**
 * Region design surface composed from shared InteractiveBoxCanvas. No rotation.
 */
export function DisplayRegionCanvas({
  inspectorHost,
  template,
  onCommitTransforms,
  onChangePadding,
  onChangeAlign,
  guides = [],
  className,
  selectionRef,
  gestureCancelRef,
  onSelectionChange,
  externalSelectionIds,
  snapEnabled,
  onSnapEnabledChange,
  readOnly = false
}: DisplayRegionCanvasProps): React.JSX.Element {
  const items: RegionBoxItem[] = useMemo(
    () =>
      template.regions.map((region) => ({
        id: region.id,
        transform: regionToTransform(region),
        zIndex: region.zIndex,
        locked: false,
        region
      })),
    [template.regions]
  )

  return (
    <InteractiveBoxCanvas
      items={items}
      referenceWidth={template.referenceWidth}
      referenceHeight={template.referenceHeight}
      onCommitTransforms={onCommitTransforms}
      guides={guides}
      safeArea={template.safeArea}
      fillAvailableHeight={inspectorHost !== undefined}
      hostClassName={
        inspectorHost !== undefined
          ? 'relative h-full w-full min-w-0 overflow-hidden rounded border border-border bg-background-secondary touch-none select-none'
          : undefined
      }
      className={className}
      stageStyle={{ backgroundColor: backgroundCss(template) }}
      selectionRef={selectionRef}
      gestureCancelRef={gestureCancelRef}
      onSelectionChange={onSelectionChange}
      externalSelectionIds={externalSelectionIds}
      snapEnabled={snapEnabled}
      onSnapEnabledChange={onSnapEnabledChange}
      showSnapToggle
      allowRotation={false}
      readOnly={readOnly}
      canvasTestId="display-region-canvas"
      stageTestId="display-region-canvas-stage"
      zoomTestId="region-canvas-zoom"
      canvasAriaLabel="Display template region canvas"
      stopKeyDownPropagation
      focusHostOnPointerDown
      getItemProps={({ region }, { selected }) => ({
        'data-testid': `region-element-${region.id}`,
        'data-region-id': region.id,
        'data-region-role': region.role,
        'data-hidden': region.visible ? 'false' : 'true',
        'aria-label': regionLabel(region),
        'aria-selected': selected,
        className:
          'flex items-center justify-center border border-white/20 text-[10px] font-semibold text-white/80',
        style: {
          opacity: region.visible ? 1 : 0.35,
          zIndex: region.zIndex,
          backgroundColor:
            typeof region.boxStyle.backgroundColor === 'string'
              ? region.boxStyle.backgroundColor
              : 'rgba(255,255,255,0.06)'
        }
      })}
      renderItem={({ region }) => region.role}
      renderInspector={({ primaryId, primaryTransform, commitTransform }) => {
        const primaryRegion =
          primaryId !== null
            ? (template.regions.find((region) => region.id === primaryId) ?? null)
            : null
        const inspector = (
          <div className={inspectorHost ? 'w-full' : 'w-[200px] shrink-0'}>
            <RegionGeometryInspector
              transform={primaryTransform}
              region={primaryRegion}
              disabled={readOnly}
              onChangeTransform={commitTransform}
              onChangePadding={
                primaryId && onChangePadding
                  ? (padding) => onChangePadding(primaryId, padding)
                  : undefined
              }
              onChangeAlign={
                primaryId && onChangeAlign ? (patch) => onChangeAlign(primaryId, patch) : undefined
              }
            />
          </div>
        )
        return inspectorHost
          ? createPortal(inspector, inspectorHost)
          : inspectorHost === null
            ? null
            : inspector
      }}
    />
  )
}
