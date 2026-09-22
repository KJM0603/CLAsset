/*
 * 변환할 이미지 목록. 파일을 훑어 자동으로 고르지 않고 여기 적은 것만 변환한다.
 * 무엇을 왜 그 폭으로 냈는지가 남아야 나중에 다시 판단할 수 있다.
 *
 * widths 를 주면 그 폭들로 srcSet 을 만든다. 원본보다 큰 폭은 건너뛴다(가짜 고해상도 금지).
 * widths 가 없으면 크기를 건드리지 않고 포맷만 바꾼다. 원본이 이미 표시 크기에 가까운 것들이다.
 *
 * sizes 는 CSS 가 실제로 그리는 폭이다. 여기가 틀리면 브라우저가 엉뚱한 후보를 고른다.
 * 100vw 로 뭉뚱그리지 않는다.
 */

/** 산출물 위치. 저장소에 커밋한다. 원본은 지우지 않는다. */
export const outputDir = 'src/assets/optimized';

/** 생성되는 manifest */
export const manifestPath = 'src/assets/imageAssets.ts';

export const defaults = { format: 'webp', quality: 80, effort: 6 };

/**
 * 이번 범위: 비로그인 첫 화면(랜딩)과 진단 경로.
 * 제외: HomePage 의 world-map-*.png 4장, 리허설 reh-stage*.png 8장, 학습 Chapter 1/3.
 *       계획서 1-A 의 "이번 범위에서 제외" 항목이다. 넣을 때는 여기에 줄만 추가하면 된다.
 */
export const assets = [
  {
    id: 'worldMap',
    src: 'src/assets/home/world-map.png',
    // 히어로 오른쪽 칸은 container-content 75rem 에서 글 칸 30rem 과 gap 을 뺀 약 704px.
    // DPR 2 를 덮으려면 1408px 이 필요해 1440 을 위 끝으로 둔다.
    widths: [480, 960, 1440],
    sizes: '(max-width: 48rem) 100vw, 704px',
    alt: '네 단계 학습 여정을 그린 지도',
  },
  {
    id: 'logo',
    src: 'src/assets/landing/logo-classet.png',
    // 헤더에서 높이로만 잡혀 90~114px 로 그려진다. 2576px 원본을 그대로 쓰고 있었다.
    widths: [128, 256, 384],
    sizes: '(min-width: 48rem) 114px, 90px',
    alt: 'CLAsset',
  },

  // 진단 캐러셀·결과 화면 캐릭터. stage 는 최대 288×240 이고 object-fit: contain 이라
  // 실제로 그려지는 폭은 236px 안팎이다. 640 이 DPR 2 를 덮는다.
  ...['turtle', 'hamster', 'ape', 'bull'].flatMap((animal) =>
    ['familiar', 'unfamiliar'].map((mood) => ({
      id: `${animal}${mood === 'familiar' ? 'Familiar' : 'Unfamiliar'}`,
      src: `src/assets/diagnosis/results/${animal}-${mood}.png`,
      widths: [320, 640],
      sizes: '288px',
    })),
  ),

  // 문항 그림. max-w-[24rem](384px) 정사각. 글자가 들어 있어 품질을 조금 올린다.
  ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({
    id: `tq0${n}`,
    src: `src/assets/diagnosis/questions/tq-0${n}.jpg`,
    widths: [384, 768],
    sizes: 'min(384px, calc(100vw - 2.5rem))',
    quality: 85,
  })),
  ...[1, 2, 3, 4].map((n) => ({
    id: `kq0${n}`,
    src: `src/assets/diagnosis/questions/kq-0${n}.jpg`,
    widths: [384, 768],
    sizes: 'min(384px, calc(100vw - 2.5rem))',
    quality: 85,
  })),

  /*
   * 아래는 원본이 이미 표시 크기에 가깝다(191~388px). 줄일 여지가 없어 포맷만 바꾼다.
   * PNG 라서 무거웠던 것이지 해상도가 과했던 게 아니다.
   *
   * charQueen 은 랜딩·학습 개요·진단 캐러셀 9번째가 같은 파일을 쓴다. 한 곳에서만 정의해
   * 파생본이 두 벌로 갈리지 않게 한다.
   */
  { id: 'charEgg', src: 'src/assets/landing/char-egg-v3.png' },
  { id: 'charLittle', src: 'src/assets/landing/char-little-v3.png' },
  // 학습 개요는 랜딩과 달리 v2 를 본다. 같은 캐릭터지만 파일이 다르므로 따로 낸다.
  { id: 'charLittleV2', src: 'src/assets/landing/char-little-v2.png' },
  { id: 'charWorkerV2', src: 'src/assets/landing/char-worker-v2.png' },
  { id: 'charQueen', src: 'src/assets/landing/char-queen-v4.png' },
  { id: 'charWorker', src: 'src/assets/landing/char-worker-v3.png' },
  { id: 'assetStock', src: 'src/assets/landing/asset-stock.png' },
  { id: 'assetBond', src: 'src/assets/landing/asset-bond.png' },
  { id: 'assetGold', src: 'src/assets/landing/asset-gold.png' },
  { id: 'assetCash', src: 'src/assets/landing/asset-cash.png' },

  /*
   * 2차: 로그인 이후 화면. 1단계에서 "이번 범위 밖"으로 미뤄 두었던 것들이다.
   * 랜딩·진단과 같은 기준으로 표시 폭을 재서 넣는다.
   */

  // Chapter 3 전략. 경제 이슈 셋이 캐러셀 안에 한꺼번에 렌더되어 전부 동시에 받는다.
  // 표시는 sm 이상에서 21rem(336px) 정사각. 1254px 원본을 그대로 쓰고 있었다.
  ...[
    ['issueDomesticCases', 'domestic-cases'],
    ['issuePandemicDeclaration', 'pandemic-declaration'],
    ['issueSupplyChain', 'supply-chain'],
  ].map(([id, file]) => ({
    id,
    src: `src/assets/learning/chapter3/${file}.png`,
    widths: [384, 768],
    sizes: '(min-width: 40rem) 336px, calc(100vw - 2.5rem)',
  })),

  // 로그인 후 홈의 학습 지도. 진척도에 따라 넷 중 한 장만 그린다. page-container 폭을 채운다.
  ...['egg', 'little-ant', 'worker-ant', 'queen-ant'].map((stage) => ({
    id: `homeMap${stage.replace(/(^|-)(\w)/g, (_, __, c) => c.toUpperCase())}`,
    src: `src/assets/home/world-map-${stage}.png`,
    widths: [480, 960, 1440],
    sizes: '(min-width: 75rem) 1152px, calc(100vw - 2.5rem)',
  })),

  // 리허설 전략 선택 카드. h-20(80px) / sm:h-38(152px) 높이로만 잡힌다.
  ...[1, 2, 3, 4].flatMap((n) =>
    ['manual', 'vault'].map((kind) => ({
      id: `rehStage${n}${kind === 'manual' ? 'Manual' : 'Vault'}`,
      src: `src/assets/rehearsal/reh-stage${n}-${kind}.png`,
      widths: [240, 480],
      sizes: '(min-width: 40rem) 190px, 100px',
    })),
  ),

  // 아래는 원본이 이미 작다. 포맷만 바꾼다.
  { id: 'charLittlePop', src: 'src/assets/learning/char-little-pop.png' },
  { id: 'charWorkerPop', src: 'src/assets/learning/char-worker-pop.png' },
  { id: 'charQueenPop', src: 'src/assets/learning/char-queen-pop.png' },
  { id: 'tutorAntIdle', src: 'src/assets/tutor/tutor-ant-idle.png' },
  { id: 'tutorAntSmile', src: 'src/assets/tutor/tutor-ant-smile.png' },
];

/*
 * public/ 으로 바로 나가는 자산. import 로 들어가지 않아 manifest 에 넣지 않는다.
 *
 * favicon 은 WebP 로 내지 않는다. 브라우저·확장·북마크 등 favicon 을 읽는 곳이 많고
 * 그중 일부는 아직 PNG 만 확실하다. 몇 KB 아끼려고 아이콘이 안 뜨는 쪽을 택하지 않는다.
 *
 * 파일명에 크기를 박아 이전 캐시를 피한다. nginx 는 루트 파일에 no-cache 를 주지만
 * 이름이 같으면 중간 캐시가 옛 216KB 를 재사용할 여지가 남는다.
 */
/*
 * 학습 Chapter 1 본문 이미지 22장.
 *
 * 파일명을 바꾸지 않는다. 이미지 URL 이 서버가 주는 학습 콘텐츠 안에 `/images/...png` 로
 * 들어 있어 프런트가 바꿀 수 없다. 그래서 WebP(페이지당 23KB)가 아니라 PNG 재인코딩
 * (페이지당 447KB)으로 간다. 20배 차이를 알고 고른 것이며, 콘텐츠 URL 을 .webp 로 바꾸는
 * 정공법은 백엔드와 별도로 합의할 일이다.
 *
 * 표시는 max-h-80(320px) + object-contain 이다. DPR 2 를 덮는 1024px 로 줄인다.
 * 원본은 src/assets/learning-content/ 로 옮겼다. import 가 없어 배포되지 않고,
 * 다시 변환할 때 여기서 읽는다. 변환 결과를 다시 변환하면 화질이 계속 깎이므로
 * public/ 의 파일을 원본으로 쓰지 않는다.
 */
const CHAPTER1_IMAGES = [
  'C1-01',
  'C1-02',
  'C1-04',
  'C1-05',
  'C1-07',
  'C1-08',
  'C1-09',
  'C1-10',
  'C1-14',
  'C1-16',
  'C1-18',
  'C1-19',
  'C1-20',
  'C1-21',
  'C1-22',
  'C1-24',
  'C1-25',
  'C1-26',
  'C1-28',
  'C1-28b',
  'C1-29',
  'C1-30',
];

export const publicAssets = [
  ...CHAPTER1_IMAGES.map((name) => ({
    src: `src/assets/learning-content/chapter1/${name}.png`,
    outDir: 'public/images/learning/chapter1',
    format: 'png',
    outputs: [{ name: `${name}.png`, width: 1024 }],
  })),
  {
    // 원본은 public/ 밖에 둔다. 두면 줄인 파일과 함께 216KB 가 그대로 배포된다.
    src: 'src/assets/brand/favicon-source.png',
    outDir: 'public',
    format: 'png',
    outputs: [
      { name: 'favicon-32.png', width: 32 },
      { name: 'favicon-48.png', width: 48 },
    ],
  },
];

/** --compare 에서 포맷을 견줄 대표 자산. 성격이 다른 넷을 고른다. */
export const compareSamples = [
  { src: 'src/assets/home/world-map.png', width: 1440, note: '큰 일러스트' },
  { src: 'src/assets/landing/logo-classet.png', width: 256, note: '투명 로고' },
  {
    src: 'src/assets/diagnosis/results/ape-familiar.png',
    width: 640,
    note: '투명 캐릭터',
  },
  {
    src: 'src/assets/diagnosis/questions/tq-01.jpg',
    width: 768,
    note: '글자 포함',
  },
];
