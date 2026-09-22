import type { ImgHTMLAttributes } from 'react';

import type { ImageAsset } from '@/assets/imageAssets';

interface ResponsiveImageProps extends ImgHTMLAttributes<HTMLImageElement> {
  /** `imageAssets` 의 항목. 폭 후보와 원본 비율이 여기 들어 있다. */
  asset: ImageAsset;
  alt: string;
}

/**
 * manifest 한 항목을 img 로 펴 주는 얇은 껍데기.
 *
 * picture/source 는 쓰지 않는다. 포맷 비교에서 AVIF 가 WebP 보다 크게 나와 WebP 한 가지만
 * 내기로 했고(계획서 1-A), 후보가 하나면 picture 는 마크업만 늘린다. 포맷이 둘로 늘면
 * 그때 이 컴포넌트 안에서만 picture 로 바꾸면 된다.
 *
 * width/height 는 로딩 전후로 상자가 흔들리지 않게 늘 넘긴다. CSS 가 크기를 정하는 자리라도
 * 비율 계산에 쓰이므로 해가 없다. 호출부에서 덮어쓸 수 있다.
 *
 * loading·fetchPriority·className 은 호출부가 정한다. 첫 화면에 필요한 그림까지
 * 여기서 일괄로 지연시키면 안 된다.
 */
export default function ResponsiveImage({
  asset,
  alt,
  ...rest
}: ResponsiveImageProps) {
  return (
    <img
      src={asset.src}
      srcSet={asset.srcSet}
      sizes={asset.srcSet ? asset.sizes : undefined}
      width={asset.width}
      height={asset.height}
      alt={alt}
      {...rest}
    />
  );
}
