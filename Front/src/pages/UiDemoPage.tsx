import Badge from '@/components/ui/Badge';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import EmptyState from '@/components/ui/EmptyState';
import ErrorState from '@/components/ui/ErrorState';
import InlineFieldError from '@/components/ui/InlineFieldError';
import Input from '@/components/ui/Input';
import Progress from '@/components/ui/Progress';
import Spinner from '@/components/ui/Spinner';
import DonutChart from '@/components/ui/chart/DonutChart';
import ValueLineChart from '@/components/ui/chart/ValueLineChart';
import { assetChartColors } from '@/components/ui/chart/chartColors';

const demoSegments = [
  { label: '주식', value: 40, color: assetChartColors.STOCK },
  { label: '채권', value: 30, color: assetChartColors.BOND },
  { label: '금', value: 10, color: assetChartColors.GOLD },
  { label: '현금', value: 20, color: assetChartColors.CASH },
];

const demoPoints = [
  { date: '2020-01-02', value: 10_000_000 },
  { date: '2020-03-19', value: 8_200_000 },
  { date: '2020-08-14', value: 10_600_000 },
  { date: '2021-01-08', value: 12_900_000 },
  { date: '2021-12-30', value: 12_100_000 },
];

const demoOverlay = {
  label: '위험중립형',
  points: [
    { date: '2020-01-02', value: 10_000_000 },
    { date: '2020-03-19', value: 9_100_000 },
    { date: '2020-08-14', value: 10_200_000 },
    { date: '2021-01-08', value: 11_300_000 },
    { date: '2021-12-30', value: 11_000_000 },
  ],
};

export default function UiDemoPage() {
  return (
    <section aria-labelledby="ui-demo-title" className="space-y-10">
      <div className="space-y-2">
        <p className="text-caption font-bold tracking-widest text-primary-hover">
          DEVELOPMENT ONLY
        </p>
        <h1 id="ui-demo-title" className="text-display text-text-1">
          공통 UI 컴포넌트
        </h1>
        <p>마우스와 Tab 키로 hover·focus 상태를 직접 확인할 수 있습니다.</p>
      </div>

      <section aria-labelledby="button-demo-title" className="space-y-4">
        <h2 id="button-demo-title" className="text-title text-text-1">
          Button
        </h2>
        <Card className="space-y-5">
          <div className="flex flex-wrap gap-3">
            <Button>Primary</Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="text">Text</Button>
            <Button variant="danger">Danger</Button>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button size="sm">Small</Button>
            <Button size="md">Default</Button>
            <Button size="lg">Large</Button>
          </div>
          <div className="flex flex-wrap gap-3">
            <Button disabled>Disabled</Button>
            <Button loading>처리하기</Button>
            <Button variant="secondary" loading loadingLabel="불러오는 중">
              불러오기
            </Button>
          </div>
        </Card>
      </section>

      <section aria-labelledby="input-demo-title" className="space-y-4">
        <h2 id="input-demo-title" className="text-title text-text-1">
          Input · InlineFieldError
        </h2>
        <Card className="grid gap-6 md:grid-cols-2">
          <Input
            label="이메일"
            type="email"
            placeholder="이메일을 입력해 주세요"
            description="로그인에 사용할 이메일이에요."
          />
          <Input
            label="이메일"
            type="email"
            defaultValue="jieun@classet.kr"
            description="입력된 기본 상태입니다."
          />
          <Input
            label="이메일"
            type="email"
            defaultValue="user@"
            errorMessage="올바른 이메일 형식을 입력해 주세요."
            required
          />
          <Input
            label="이메일"
            type="email"
            defaultValue="입력할 수 없어요"
            description="가입 후에는 변경할 수 없어요."
            disabled
          />
          <div>
            <p className="text-caption font-semibold text-text-1">
              독립 인라인 오류
            </p>
            <InlineFieldError>필수 약관에 동의해 주세요.</InlineFieldError>
          </div>
        </Card>
      </section>

      <section aria-labelledby="card-badge-demo-title" className="space-y-4">
        <h2 id="card-badge-demo-title" className="text-title text-text-1">
          Card · Badge
        </h2>
        <div className="grid gap-4 md:grid-cols-3">
          <Card>
            <p className="font-semibold text-text-1">Default Card</p>
          </Card>
          <Card variant="accent">
            <p className="font-semibold text-text-1">Accent Card</p>
          </Card>
          <Card variant="error">
            <p className="font-semibold text-text-1">Error Card</p>
          </Card>
        </div>
        <Card className="flex flex-wrap gap-3">
          <Badge>진행 중</Badge>
          <Badge variant="complete">완료</Badge>
          <Badge variant="locked">잠김</Badge>
          <Badge variant="error">오류</Badge>
        </Card>
      </section>

      <section aria-labelledby="progress-demo-title" className="space-y-4">
        <h2 id="progress-demo-title" className="text-title text-text-1">
          Progress · Spinner
        </h2>
        <Card className="space-y-6">
          <Progress label="전체 학습 진행률" value={33} />
          <Progress
            label="묶음 안 화면 진행률"
            value={2}
            max={3}
            variant="subtle"
          />
          <div className="flex items-center gap-6">
            <Spinner size="sm" label="작은 로딩 표시" />
            <Spinner size="md" label="기본 로딩 표시" />
            <Spinner size="lg" label="큰 로딩 표시" />
          </div>
        </Card>
      </section>

      <section aria-labelledby="state-demo-title" className="space-y-4">
        <h2 id="state-demo-title" className="text-title text-text-1">
          ErrorState · EmptyState
        </h2>
        <div className="space-y-4">
          <ErrorState
            title="데이터를 불러오지 못했어요."
            description="입력값은 유지되어 있습니다. 잠시 후 다시 시도해 주세요."
            action={<Button>다시 시도</Button>}
          />
          <EmptyState
            title="아직 저장한 결과가 없어요."
            description="테스트나 전략 실험실을 완료하면 결과를 확인할 수 있어요."
            action={<Button variant="secondary">테스트 시작</Button>}
          />
        </div>
      </section>

      <section aria-labelledby="chart-demo-title" className="space-y-4">
        <h2 id="chart-demo-title" className="text-title text-text-1">
          DonutChart · ValueLineChart
        </h2>
        <Card className="space-y-6">
          <div className="flex flex-wrap items-center gap-6">
            <DonutChart segments={demoSegments} label="자산 배분 합계 100%">
              <span className="text-caption text-text-3">합계</span>
              <output className="text-title text-text-1">100%</output>
            </DonutChart>
            <DonutChart
              segments={demoSegments.slice(0, 2)}
              size={96}
              thickness={14}
              label="자산 배분 합계 70%"
            />
            <ul className="grid grid-cols-2 gap-x-6 gap-y-2 text-caption text-text-2">
              {demoSegments.map((segment) => (
                <li key={segment.label} className="flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="size-2.5 rounded-full"
                    style={{ background: segment.color }}
                  />
                  {segment.label} {segment.value}%
                </li>
              ))}
            </ul>
          </div>
          <ValueLineChart
            points={demoPoints}
            baseline={10_000_000}
            overlay={demoOverlay}
            intervals={[
              {
                id: 'demo-mdd',
                startDate: '2020-02-20',
                endDate: '2020-03-19',
                // 번호 배지의 배경이기도 하다. 결과 화면과 같은 값을 쓴다.
                color: 'var(--color-primary-hover)',
              },
            ]}
            label="일별 평가금액 그래프 예시. 내 전략과 위험중립형을 함께 보여줍니다."
          />
        </Card>
      </section>
    </section>
  );
}
