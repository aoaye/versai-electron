/* eslint-disable react-refresh/only-export-components */
import type { CSSProperties, ReactNode } from 'react'
import { useRef } from 'react'
import {
  imageBackgroundStyle,
  resolveDeckAsset,
  shapeElementStyle,
  videoPlaceholderStyle,
  type BoxStyle,
  type FocalPoint,
  type ImageCrop,
  type NativeElement,
  type ResolveDeckAssetOptions
} from '@shared/slideDocuments'
import { useMediaPlaybackFollower } from '../hooks/useMediaPlaybackFollower'

export interface RenderNativeOptions extends ResolveDeckAssetOptions {
  /** When true, show missing-asset chrome (editor). Output uses quieter fallback. */
  showMissingChrome?: boolean
  onRelink?: (elementId: string) => void
  /** Live presentation: allow controlled video playback instead of static placeholder. */
  liveVideo?: {
    isPlaying: boolean
    currentTime: number
    isMuted: boolean
    isLooping: boolean
  }
}

function MissingAssetPlaceholder({
  label,
  onRelink,
  showChrome
}: {
  label: string
  onRelink?: () => void
  showChrome: boolean
}): React.JSX.Element {
  return (
    <div
      className="flex h-full w-full flex-col items-center justify-center gap-1 bg-black/40 text-[10px] text-white/80"
      data-testid="missing-asset-placeholder"
      data-missing-asset="true"
    >
      <span>{showChrome ? `Missing ${label}` : label}</span>
      {showChrome && onRelink ? (
        <button
          type="button"
          className="rounded border border-white/40 px-1.5 py-0.5 text-[9px] uppercase hover:bg-white/10"
          data-testid="relink-asset"
          data-canvas-interactive="true"
          onPointerDown={(event) => {
            event.stopPropagation()
          }}
          onClick={(event) => {
            event.stopPropagation()
            onRelink()
          }}
        >
          Relink
        </button>
      ) : null}
    </div>
  )
}

export function renderNativeShape(element: Extract<NativeElement, { kind: 'shape' }>): ReactNode {
  const style = shapeElementStyle({
    shapeType: element.shapeType,
    boxStyle: element.boxStyle
  }) as CSSProperties
  return (
    <div
      className="h-full w-full"
      style={style}
      data-testid="native-shape"
      data-shape-type={element.shapeType}
    />
  )
}

export function renderNativeImage(
  element: Extract<NativeElement, { kind: 'image' }>,
  options: RenderNativeOptions = {}
): ReactNode {
  const resolved = resolveDeckAsset(element.asset, options)
  if (resolved.status !== 'ok') {
    return (
      <MissingAssetPlaceholder
        label="image"
        showChrome={options.showMissingChrome !== false}
        onRelink={options.onRelink ? () => options.onRelink?.(element.id) : undefined}
      />
    )
  }
  const style = imageBackgroundStyle({
    objectFit: element.objectFit,
    crop: element.crop,
    focalPoint: element.focalPoint,
    resolved
  }) as CSSProperties
  return <div className="h-full w-full" style={style} data-testid="native-image" />
}

/**
 * Editor / projection video: muted static placeholder (poster or label).
 * Never auto-plays audio in the design canvas.
 */
export function renderNativeVideoPlaceholder(
  element: Extract<NativeElement, { kind: 'video' }>,
  options: RenderNativeOptions = {}
): ReactNode {
  const resolved = resolveDeckAsset(element.asset, options)
  const posterResolved = element.poster ? resolveDeckAsset(element.poster, options) : undefined

  if (resolved.status !== 'ok' && (!posterResolved || posterResolved.status !== 'ok')) {
    return (
      <MissingAssetPlaceholder
        label="video"
        showChrome={options.showMissingChrome !== false}
        onRelink={options.onRelink ? () => options.onRelink?.(element.id) : undefined}
      />
    )
  }

  const style = videoPlaceholderStyle({ resolved, posterResolved }) as CSSProperties
  return (
    <div
      className="relative flex h-full w-full items-center justify-center overflow-hidden bg-black text-[10px] text-white/70"
      style={style}
      data-testid="native-video-placeholder"
      data-video-muted="true"
      data-video-playing="false"
      aria-label="Video (muted in editor)"
    >
      {posterResolved?.status === 'ok' ? null : resolved.status === 'ok' ? (
        <video
          src={resolved.url}
          muted
          playsInline
          preload="metadata"
          autoPlay={false}
          className="pointer-events-none h-full w-full object-contain"
        />
      ) : (
        'Video'
      )}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute flex h-8 w-8 items-center justify-center rounded-full bg-black/60 text-white shadow"
      >
        ▶
      </span>
    </div>
  )
}

function LiveControlledVideo({
  src,
  playback,
  elementMuted
}: {
  src: string
  playback: NonNullable<RenderNativeOptions['liveVideo']>
  elementMuted?: boolean
}): React.JSX.Element {
  const ref = useRef<HTMLVideoElement>(null)
  useMediaPlaybackFollower(ref, {
    isPlaying: playback.isPlaying,
    currentTime: playback.currentTime,
    isMuted: Boolean(playback.isMuted || elementMuted),
    isLooping: playback.isLooping
  })

  return (
    <video
      ref={ref}
      data-testid="native-video-live"
      src={src}
      className="h-full w-full object-contain"
      playsInline
      autoPlay={false}
      muted={Boolean(playback.isMuted || elementMuted)}
      loop={playback.isLooping}
    />
  )
}

/** Projected SlideElement-shaped media/shape render using the same style helpers. */
export function renderProjectedMedia(props: {
  type: 'image' | 'shape' | 'video'
  shapeType?: 'rect' | 'ellipse' | 'line'
  boxStyle?: BoxStyle
  imagePath?: string
  videoPath?: string
  posterPath?: string
  objectFit?: 'contain' | 'cover' | 'fill'
  crop?: ImageCrop
  focalPoint?: FocalPoint
  muted?: boolean
  live?: RenderNativeOptions['liveVideo']
  assetExists?: (path: string) => boolean
  showMissingChrome?: boolean
}): ReactNode {
  if (props.type === 'shape' && props.shapeType) {
    return renderNativeShape({
      id: 'projected',
      kind: 'shape',
      shapeType: props.shapeType,
      transform: { x: 0, y: 0, w: 100, h: 100 },
      zIndex: 0,
      boxStyle: props.boxStyle
    })
  }

  if (props.type === 'image') {
    return renderNativeImage(
      {
        id: 'projected',
        kind: 'image',
        transform: { x: 0, y: 0, w: 100, h: 100 },
        zIndex: 0,
        asset: { kind: 'path', path: props.imagePath || '' },
        objectFit: props.objectFit,
        crop: props.crop,
        focalPoint: props.focalPoint
      },
      { assetExists: props.assetExists, showMissingChrome: props.showMissingChrome ?? false }
    )
  }

  if (props.type === 'video') {
    if (props.live && props.videoPath) {
      const resolved = resolveDeckAsset(
        { kind: 'path', path: props.videoPath },
        { assetExists: props.assetExists }
      )
      if (resolved.status !== 'ok') {
        return <MissingAssetPlaceholder label="video" showChrome={false} />
      }
      return (
        <LiveControlledVideo src={resolved.url} playback={props.live} elementMuted={props.muted} />
      )
    }
    return renderNativeVideoPlaceholder(
      {
        id: 'projected',
        kind: 'video',
        transform: { x: 0, y: 0, w: 100, h: 100 },
        zIndex: 0,
        asset: { kind: 'path', path: props.videoPath || '' },
        muted: props.muted ?? true,
        poster: props.posterPath ? { kind: 'path', path: props.posterPath } : undefined
      },
      { assetExists: props.assetExists, showMissingChrome: props.showMissingChrome ?? false }
    )
  }

  return null
}

export function renderNativeElementContent(
  element: NativeElement,
  options: RenderNativeOptions = {}
): ReactNode {
  if (element.kind === 'shape') return renderNativeShape(element)
  if (element.kind === 'image') return renderNativeImage(element, options)
  if (element.kind === 'video') return renderNativeVideoPlaceholder(element, options)
  return null
}
