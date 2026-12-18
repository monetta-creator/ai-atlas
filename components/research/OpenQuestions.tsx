import Link from 'next/link';
import type { QuestionPaperLine, ResearchQuestion } from '@/lib/data';
import { leanOf } from '@/lib/research/preprint/questions-core';

// What the research is arguing about: a question, its two answers, and one
// dot per paper on the side its result supports. The dots are a picture of
// the list under "See the papers", which carries everything they show.

const plural = (n: number) => `${n} paper${n === 1 ? '' : 's'}`;

function Dots({ papers, side }: { papers: QuestionPaperLine[]; side: string }) {
  return <>{papers.map((p) => <i key={p.id} className="rh-dot" data-side={side} title={p.headline} />)}</>;
}

function Papers({ title, side, papers }: { title: string; side: string; papers: QuestionPaperLine[] }) {
  if (!papers.length) return null;
  return (
    <div>
      <h4><i className="rh-dot" data-side={side} aria-hidden="true" />{title}</h4>
      <ul>
        {papers.map((p) => (
          <li key={p.id}><Link href={`/research/${p.id}`}>{p.headline.replace(/\.$/, '')}</Link><span>{p.why}</span></li>
        ))}
      </ul>
    </div>
  );
}

export default function OpenQuestions({ questions }: { questions: ResearchQuestion[] }) {
  return (
    <div className="rh-qs">
      {questions.map((x) => {
        const on = (s: string) => x.papers.filter((p) => p.side === s);
        const a = on('a');
        const b = on('b');
        const mid = on('between');
        const lean = leanOf(x.papers);
        return (
          <article key={x.id} id={`q-${x.id}`} className="rh-q">
            <div className="rh-q__text">
              <h3>{x.question}</h3>
              <p>{x.summary}</p>
            </div>
            <div className="rh-q__chart" role="img" aria-label={`${plural(a.length)} for "${x.side_a}", ${plural(b.length)} for "${x.side_b}", ${plural(mid.length)} in between`}>
              <span className="rh-q__side" data-lean={lean === 'a' ? '' : undefined}>{x.side_a}</span>
              <span className="rh-q__side rh-q__side--b" data-lean={lean === 'b' ? '' : undefined}>{x.side_b}</span>
              <span className="rh-q__arm rh-q__arm--a"><Dots papers={a} side="a" /></span>
              <span className="rh-q__arm rh-q__arm--mid"><Dots papers={mid} side="between" /></span>
              <span className="rh-q__arm"><Dots papers={b} side="b" /></span>
            </div>
            <details>
              <summary className="disclosure">See the {plural(x.papers.length)}</summary>
              <div className="rh-q__papers">
                <Papers title={x.side_a} side="a" papers={a} />
                <Papers title={x.side_b} side="b" papers={b} />
                <Papers title="It depends" side="between" papers={mid} />
              </div>
              <p><Link href={`/?q=${encodeURIComponent(`${x.question} What does the recent research show?`)}`} className="btn btn--sm">Ask About This</Link></p>
            </details>
          </article>
        );
      })}
    </div>
  );
}
