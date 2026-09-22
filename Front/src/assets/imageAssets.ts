/* 이 파일은 scripts/optimize-images.mjs 가 만든다. 직접 고치지 말 것.
 * 폭·품질·대상은 scripts/image-assets.config.mjs 에서 바꾸고 다시 생성한다.
 *
 * width/height 는 fallback src 의 값이다. 로딩 전후로 상자 크기가 흔들리지 않게
 * 호출부에서 그대로 넘기거나 CSS 로 같은 비율을 잡아 준다.
 */

import worldMap480 from './optimized/world-map-480.webp';
import worldMap960 from './optimized/world-map-960.webp';
import worldMap1440 from './optimized/world-map-1440.webp';
import logo128 from './optimized/logo-classet-128.webp';
import logo256 from './optimized/logo-classet-256.webp';
import logo384 from './optimized/logo-classet-384.webp';
import turtleFamiliar320 from './optimized/turtle-familiar-320.webp';
import turtleFamiliar640 from './optimized/turtle-familiar-640.webp';
import turtleUnfamiliar320 from './optimized/turtle-unfamiliar-320.webp';
import turtleUnfamiliar640 from './optimized/turtle-unfamiliar-640.webp';
import hamsterFamiliar320 from './optimized/hamster-familiar-320.webp';
import hamsterFamiliar640 from './optimized/hamster-familiar-640.webp';
import hamsterUnfamiliar320 from './optimized/hamster-unfamiliar-320.webp';
import hamsterUnfamiliar640 from './optimized/hamster-unfamiliar-640.webp';
import apeFamiliar320 from './optimized/ape-familiar-320.webp';
import apeFamiliar640 from './optimized/ape-familiar-640.webp';
import apeUnfamiliar320 from './optimized/ape-unfamiliar-320.webp';
import apeUnfamiliar640 from './optimized/ape-unfamiliar-640.webp';
import bullFamiliar320 from './optimized/bull-familiar-320.webp';
import bullFamiliar640 from './optimized/bull-familiar-640.webp';
import bullUnfamiliar320 from './optimized/bull-unfamiliar-320.webp';
import bullUnfamiliar640 from './optimized/bull-unfamiliar-640.webp';
import tq01384 from './optimized/tq-01-384.webp';
import tq01768 from './optimized/tq-01-768.webp';
import tq02384 from './optimized/tq-02-384.webp';
import tq02768 from './optimized/tq-02-768.webp';
import tq03384 from './optimized/tq-03-384.webp';
import tq03768 from './optimized/tq-03-768.webp';
import tq04384 from './optimized/tq-04-384.webp';
import tq04768 from './optimized/tq-04-768.webp';
import tq05384 from './optimized/tq-05-384.webp';
import tq05768 from './optimized/tq-05-768.webp';
import tq06384 from './optimized/tq-06-384.webp';
import tq06768 from './optimized/tq-06-768.webp';
import tq07384 from './optimized/tq-07-384.webp';
import tq07768 from './optimized/tq-07-768.webp';
import tq08384 from './optimized/tq-08-384.webp';
import tq08768 from './optimized/tq-08-768.webp';
import kq01384 from './optimized/kq-01-384.webp';
import kq01768 from './optimized/kq-01-768.webp';
import kq02384 from './optimized/kq-02-384.webp';
import kq02768 from './optimized/kq-02-768.webp';
import kq03384 from './optimized/kq-03-384.webp';
import kq03768 from './optimized/kq-03-768.webp';
import kq04384 from './optimized/kq-04-384.webp';
import kq04768 from './optimized/kq-04-768.webp';
import charEggSrc from './optimized/char-egg-v3.webp';
import charLittleSrc from './optimized/char-little-v3.webp';
import charLittleV2Src from './optimized/char-little-v2.webp';
import charWorkerV2Src from './optimized/char-worker-v2.webp';
import charQueenSrc from './optimized/char-queen-v4.webp';
import charWorkerSrc from './optimized/char-worker-v3.webp';
import assetStockSrc from './optimized/asset-stock.webp';
import assetBondSrc from './optimized/asset-bond.webp';
import assetGoldSrc from './optimized/asset-gold.webp';
import assetCashSrc from './optimized/asset-cash.webp';
import issueDomesticCases384 from './optimized/domestic-cases-384.webp';
import issueDomesticCases768 from './optimized/domestic-cases-768.webp';
import issuePandemicDeclaration384 from './optimized/pandemic-declaration-384.webp';
import issuePandemicDeclaration768 from './optimized/pandemic-declaration-768.webp';
import issueSupplyChain384 from './optimized/supply-chain-384.webp';
import issueSupplyChain768 from './optimized/supply-chain-768.webp';
import homeMapEgg480 from './optimized/world-map-egg-480.webp';
import homeMapEgg960 from './optimized/world-map-egg-960.webp';
import homeMapEgg1440 from './optimized/world-map-egg-1440.webp';
import homeMapLittleAnt480 from './optimized/world-map-little-ant-480.webp';
import homeMapLittleAnt960 from './optimized/world-map-little-ant-960.webp';
import homeMapLittleAnt1440 from './optimized/world-map-little-ant-1440.webp';
import homeMapWorkerAnt480 from './optimized/world-map-worker-ant-480.webp';
import homeMapWorkerAnt960 from './optimized/world-map-worker-ant-960.webp';
import homeMapWorkerAnt1440 from './optimized/world-map-worker-ant-1440.webp';
import homeMapQueenAnt480 from './optimized/world-map-queen-ant-480.webp';
import homeMapQueenAnt960 from './optimized/world-map-queen-ant-960.webp';
import homeMapQueenAnt1440 from './optimized/world-map-queen-ant-1440.webp';
import rehStage1Manual240 from './optimized/reh-stage1-manual-240.webp';
import rehStage1Manual480 from './optimized/reh-stage1-manual-480.webp';
import rehStage1Vault240 from './optimized/reh-stage1-vault-240.webp';
import rehStage1Vault480 from './optimized/reh-stage1-vault-480.webp';
import rehStage2Manual240 from './optimized/reh-stage2-manual-240.webp';
import rehStage2Manual480 from './optimized/reh-stage2-manual-480.webp';
import rehStage2Vault240 from './optimized/reh-stage2-vault-240.webp';
import rehStage2Vault480 from './optimized/reh-stage2-vault-480.webp';
import rehStage3Manual240 from './optimized/reh-stage3-manual-240.webp';
import rehStage3Manual480 from './optimized/reh-stage3-manual-480.webp';
import rehStage3Vault240 from './optimized/reh-stage3-vault-240.webp';
import rehStage3Vault480 from './optimized/reh-stage3-vault-480.webp';
import rehStage4Manual240 from './optimized/reh-stage4-manual-240.webp';
import rehStage4Manual480 from './optimized/reh-stage4-manual-480.webp';
import rehStage4Vault240 from './optimized/reh-stage4-vault-240.webp';
import rehStage4Vault480 from './optimized/reh-stage4-vault-480.webp';
import charLittlePopSrc from './optimized/char-little-pop.webp';
import charWorkerPopSrc from './optimized/char-worker-pop.webp';
import charQueenPopSrc from './optimized/char-queen-pop.webp';
import tutorAntIdleSrc from './optimized/tutor-ant-idle.webp';
import tutorAntSmileSrc from './optimized/tutor-ant-smile.webp';

export interface ImageAsset {
  src: string;
  srcSet?: string;
  sizes?: string;
  width: number;
  height: number;
}

export const imageAssets = {
  worldMap: {
    src: worldMap1440,
    srcSet: `${worldMap480} 480w, ${worldMap960} 960w, ${worldMap1440} 1440w`,
    sizes: '(max-width: 48rem) 100vw, 704px',
    width: 1440,
    height: 811,
  },
  logo: {
    src: logo384,
    srcSet: `${logo128} 128w, ${logo256} 256w, ${logo384} 384w`,
    sizes: '(min-width: 48rem) 114px, 90px',
    width: 384,
    height: 94,
  },
  turtleFamiliar: {
    src: turtleFamiliar640,
    srcSet: `${turtleFamiliar320} 320w, ${turtleFamiliar640} 640w`,
    sizes: '288px',
    width: 640,
    height: 747,
  },
  turtleUnfamiliar: {
    src: turtleUnfamiliar640,
    srcSet: `${turtleUnfamiliar320} 320w, ${turtleUnfamiliar640} 640w`,
    sizes: '288px',
    width: 640,
    height: 694,
  },
  hamsterFamiliar: {
    src: hamsterFamiliar640,
    srcSet: `${hamsterFamiliar320} 320w, ${hamsterFamiliar640} 640w`,
    sizes: '288px',
    width: 640,
    height: 465,
  },
  hamsterUnfamiliar: {
    src: hamsterUnfamiliar640,
    srcSet: `${hamsterUnfamiliar320} 320w, ${hamsterUnfamiliar640} 640w`,
    sizes: '288px',
    width: 640,
    height: 550,
  },
  apeFamiliar: {
    src: apeFamiliar640,
    srcSet: `${apeFamiliar320} 320w, ${apeFamiliar640} 640w`,
    sizes: '288px',
    width: 640,
    height: 663,
  },
  apeUnfamiliar: {
    src: apeUnfamiliar640,
    srcSet: `${apeUnfamiliar320} 320w, ${apeUnfamiliar640} 640w`,
    sizes: '288px',
    width: 640,
    height: 575,
  },
  bullFamiliar: {
    src: bullFamiliar640,
    srcSet: `${bullFamiliar320} 320w, ${bullFamiliar640} 640w`,
    sizes: '288px',
    width: 640,
    height: 651,
  },
  bullUnfamiliar: {
    src: bullUnfamiliar640,
    srcSet: `${bullUnfamiliar320} 320w, ${bullUnfamiliar640} 640w`,
    sizes: '288px',
    width: 640,
    height: 571,
  },
  tq01: {
    src: tq01768,
    srcSet: `${tq01384} 384w, ${tq01768} 768w`,
    sizes: 'min(384px, calc(100vw - 2.5rem))',
    width: 768,
    height: 768,
  },
  tq02: {
    src: tq02768,
    srcSet: `${tq02384} 384w, ${tq02768} 768w`,
    sizes: 'min(384px, calc(100vw - 2.5rem))',
    width: 768,
    height: 768,
  },
  tq03: {
    src: tq03768,
    srcSet: `${tq03384} 384w, ${tq03768} 768w`,
    sizes: 'min(384px, calc(100vw - 2.5rem))',
    width: 768,
    height: 768,
  },
  tq04: {
    src: tq04768,
    srcSet: `${tq04384} 384w, ${tq04768} 768w`,
    sizes: 'min(384px, calc(100vw - 2.5rem))',
    width: 768,
    height: 768,
  },
  tq05: {
    src: tq05768,
    srcSet: `${tq05384} 384w, ${tq05768} 768w`,
    sizes: 'min(384px, calc(100vw - 2.5rem))',
    width: 768,
    height: 768,
  },
  tq06: {
    src: tq06768,
    srcSet: `${tq06384} 384w, ${tq06768} 768w`,
    sizes: 'min(384px, calc(100vw - 2.5rem))',
    width: 768,
    height: 768,
  },
  tq07: {
    src: tq07768,
    srcSet: `${tq07384} 384w, ${tq07768} 768w`,
    sizes: 'min(384px, calc(100vw - 2.5rem))',
    width: 768,
    height: 768,
  },
  tq08: {
    src: tq08768,
    srcSet: `${tq08384} 384w, ${tq08768} 768w`,
    sizes: 'min(384px, calc(100vw - 2.5rem))',
    width: 768,
    height: 768,
  },
  kq01: {
    src: kq01768,
    srcSet: `${kq01384} 384w, ${kq01768} 768w`,
    sizes: 'min(384px, calc(100vw - 2.5rem))',
    width: 768,
    height: 768,
  },
  kq02: {
    src: kq02768,
    srcSet: `${kq02384} 384w, ${kq02768} 768w`,
    sizes: 'min(384px, calc(100vw - 2.5rem))',
    width: 768,
    height: 768,
  },
  kq03: {
    src: kq03768,
    srcSet: `${kq03384} 384w, ${kq03768} 768w`,
    sizes: 'min(384px, calc(100vw - 2.5rem))',
    width: 768,
    height: 768,
  },
  kq04: {
    src: kq04768,
    srcSet: `${kq04384} 384w, ${kq04768} 768w`,
    sizes: 'min(384px, calc(100vw - 2.5rem))',
    width: 768,
    height: 768,
  },
  charEgg: {
    src: charEggSrc,
    width: 268,
    height: 355,
  },
  charLittle: {
    src: charLittleSrc,
    width: 388,
    height: 756,
  },
  charLittleV2: {
    src: charLittleV2Src,
    width: 279,
    height: 464,
  },
  charWorkerV2: {
    src: charWorkerV2Src,
    width: 327,
    height: 524,
  },
  charQueen: {
    src: charQueenSrc,
    width: 383,
    height: 562,
  },
  charWorker: {
    src: charWorkerSrc,
    width: 241,
    height: 465,
  },
  assetStock: {
    src: assetStockSrc,
    width: 191,
    height: 200,
  },
  assetBond: {
    src: assetBondSrc,
    width: 171,
    height: 200,
  },
  assetGold: {
    src: assetGoldSrc,
    width: 200,
    height: 191,
  },
  assetCash: {
    src: assetCashSrc,
    width: 199,
    height: 200,
  },
  issueDomesticCases: {
    src: issueDomesticCases768,
    srcSet: `${issueDomesticCases384} 384w, ${issueDomesticCases768} 768w`,
    sizes: '(min-width: 40rem) 336px, calc(100vw - 2.5rem)',
    width: 768,
    height: 768,
  },
  issuePandemicDeclaration: {
    src: issuePandemicDeclaration768,
    srcSet: `${issuePandemicDeclaration384} 384w, ${issuePandemicDeclaration768} 768w`,
    sizes: '(min-width: 40rem) 336px, calc(100vw - 2.5rem)',
    width: 768,
    height: 768,
  },
  issueSupplyChain: {
    src: issueSupplyChain768,
    srcSet: `${issueSupplyChain384} 384w, ${issueSupplyChain768} 768w`,
    sizes: '(min-width: 40rem) 336px, calc(100vw - 2.5rem)',
    width: 768,
    height: 768,
  },
  homeMapEgg: {
    src: homeMapEgg1440,
    srcSet: `${homeMapEgg480} 480w, ${homeMapEgg960} 960w, ${homeMapEgg1440} 1440w`,
    sizes: '(min-width: 75rem) 1152px, calc(100vw - 2.5rem)',
    width: 1440,
    height: 810,
  },
  homeMapLittleAnt: {
    src: homeMapLittleAnt1440,
    srcSet: `${homeMapLittleAnt480} 480w, ${homeMapLittleAnt960} 960w, ${homeMapLittleAnt1440} 1440w`,
    sizes: '(min-width: 75rem) 1152px, calc(100vw - 2.5rem)',
    width: 1440,
    height: 810,
  },
  homeMapWorkerAnt: {
    src: homeMapWorkerAnt1440,
    srcSet: `${homeMapWorkerAnt480} 480w, ${homeMapWorkerAnt960} 960w, ${homeMapWorkerAnt1440} 1440w`,
    sizes: '(min-width: 75rem) 1152px, calc(100vw - 2.5rem)',
    width: 1440,
    height: 810,
  },
  homeMapQueenAnt: {
    src: homeMapQueenAnt1440,
    srcSet: `${homeMapQueenAnt480} 480w, ${homeMapQueenAnt960} 960w, ${homeMapQueenAnt1440} 1440w`,
    sizes: '(min-width: 75rem) 1152px, calc(100vw - 2.5rem)',
    width: 1440,
    height: 810,
  },
  rehStage1Manual: {
    src: rehStage1Manual480,
    srcSet: `${rehStage1Manual240} 240w, ${rehStage1Manual480} 480w`,
    sizes: '(min-width: 40rem) 190px, 100px',
    width: 480,
    height: 384,
  },
  rehStage1Vault: {
    src: rehStage1Vault480,
    srcSet: `${rehStage1Vault240} 240w, ${rehStage1Vault480} 480w`,
    sizes: '(min-width: 40rem) 190px, 100px',
    width: 480,
    height: 384,
  },
  rehStage2Manual: {
    src: rehStage2Manual480,
    srcSet: `${rehStage2Manual240} 240w, ${rehStage2Manual480} 480w`,
    sizes: '(min-width: 40rem) 190px, 100px',
    width: 480,
    height: 384,
  },
  rehStage2Vault: {
    src: rehStage2Vault480,
    srcSet: `${rehStage2Vault240} 240w, ${rehStage2Vault480} 480w`,
    sizes: '(min-width: 40rem) 190px, 100px',
    width: 480,
    height: 384,
  },
  rehStage3Manual: {
    src: rehStage3Manual480,
    srcSet: `${rehStage3Manual240} 240w, ${rehStage3Manual480} 480w`,
    sizes: '(min-width: 40rem) 190px, 100px',
    width: 480,
    height: 384,
  },
  rehStage3Vault: {
    src: rehStage3Vault480,
    srcSet: `${rehStage3Vault240} 240w, ${rehStage3Vault480} 480w`,
    sizes: '(min-width: 40rem) 190px, 100px',
    width: 480,
    height: 384,
  },
  rehStage4Manual: {
    src: rehStage4Manual480,
    srcSet: `${rehStage4Manual240} 240w, ${rehStage4Manual480} 480w`,
    sizes: '(min-width: 40rem) 190px, 100px',
    width: 480,
    height: 384,
  },
  rehStage4Vault: {
    src: rehStage4Vault480,
    srcSet: `${rehStage4Vault240} 240w, ${rehStage4Vault480} 480w`,
    sizes: '(min-width: 40rem) 190px, 100px',
    width: 480,
    height: 384,
  },
  charLittlePop: {
    src: charLittlePopSrc,
    width: 223,
    height: 285,
  },
  charWorkerPop: {
    src: charWorkerPopSrc,
    width: 197,
    height: 297,
  },
  charQueenPop: {
    src: charQueenPopSrc,
    width: 383,
    height: 562,
  },
  tutorAntIdle: {
    src: tutorAntIdleSrc,
    width: 192,
    height: 192,
  },
  tutorAntSmile: {
    src: tutorAntSmileSrc,
    width: 192,
    height: 192,
  },
} satisfies Record<string, ImageAsset>;

export type ImageAssetName = keyof typeof imageAssets;
