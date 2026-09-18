import { useState } from 'react';
import LearningText from './LearningText';
import type { LearningElement, LearningPage } from './types';
import LearningQuestion, { type LearningAnswers } from './LearningQuestion';

interface AnswerProps {
  answers: LearningAnswers;
  onChoice: (questionId: string, optionId: string) => void;
  onMatch: (matchingId: string, itemId: string, optionId: string) => void;
}

function LearningImage({
  image,
}: {
  image: NonNullable<LearningPage['image']>;
}) {
  const [failed, setFailed] = useState(false);
  return failed ? (
    <p role="status" className="rounded-control bg-surface-2 p-4">
      이미지를 불러오지 못했어요. {image.alt}
    </p>
  ) : (
    <img
      src={image.src}
      alt={image.alt}
      onError={() => setFailed(true)}
      className="mx-auto max-h-80 w-full rounded-card object-contain"
    />
  );
}

export default function LearningContent({
  page,
  ...answerProps
}: { page: LearningPage } & AnswerProps) {
  // 핵심 문장은 페이지에서 가장 먼저 읽히도록 제목 바로 아래로 올린다.
  const keyMessages = page.elements.filter(
    (element) => element.type === 'KEY_MESSAGE',
  );
  const rest = page.elements.filter(
    (element) => element.type !== 'KEY_MESSAGE',
  );
  return (
    <div className="space-y-6">
      {keyMessages.map((element, index) => (
        <ContentElement
          key={`${page.pageId}-key-${index}`}
          element={element}
          {...answerProps}
        />
      ))}
      {page.image && <LearningImage key={page.image.src} image={page.image} />}
      {rest.map((element, index) => (
        <ContentElement
          key={`${page.pageId}-${index}`}
          element={element}
          {...answerProps}
        />
      ))}
    </div>
  );
}

function ContentElement({
  element,
  ...answerProps
}: { element: LearningElement } & AnswerProps) {
  switch (element.type) {
    case 'QUIZ':
    case 'MATCHING':
      return <LearningQuestion element={element} {...answerProps} />;
    case 'TABLE':
      return (
        <div
          className="overflow-x-auto rounded-control border border-border"
          role="region"
          aria-label={element.title ?? '학습 비교표'}
          tabIndex={0}
        >
          <table className="w-full text-left text-body">
            <caption className="sr-only">
              {element.title ?? '학습 비교표'}
            </caption>
            <thead className="bg-surface-2">
              <tr>
                {element.headers.map((header, i) => (
                  <th key={i} scope="col" className="min-w-28 p-3">
                    {header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {element.rows.map((row, i) => (
                <tr key={i} className="border-t border-border">
                  {row.map((cell, j) => (
                    <td key={j} className="p-3 align-top">
                      <LearningText text={cell} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case 'LIST':
      return (
        <section className="space-y-3 rounded-control border border-border p-4">
          {element.title && <h2 className="text-subtitle">{element.title}</h2>}
          <ul className="list-disc space-y-2 pl-5">
            {element.items.map((item, i) => (
              <li key={i}>
                <LearningText text={item} />
              </li>
            ))}
          </ul>
        </section>
      );
    case 'QUESTION':
      return (
        <blockquote className="border-l-4 border-primary pl-4 text-subtitle text-text-1">
          {element.text}
        </blockquote>
      );
    case 'KEY_MESSAGE':
      return (
        <aside className="rounded-control border border-tint-border bg-tint p-5">
          <p className="text-lg font-semibold text-primary-hover">
            {element.text}
          </p>
        </aside>
      );
    case 'NOTICE':
      return (
        <aside className="space-y-2 rounded-control border border-warning-border bg-warning-bg p-4 text-warning-text">
          <h2 className="font-semibold">
            {element.title ?? '함께 알아두세요'}
          </h2>
          <p>{element.text}</p>
        </aside>
      );
    case 'TEXT':
      return (
        <section className="space-y-2">
          {element.title && <h2 className="text-subtitle">{element.title}</h2>}
          <p className="whitespace-pre-line leading-relaxed">
            <LearningText text={element.text} />
          </p>
        </section>
      );
    default:
      return <p role="alert">표시할 수 없는 학습 요소입니다.</p>;
  }
}
