import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { BreathSession } from "@/components/breath";
import { BadgeShelf } from "@/components/shelf";
import { useGroup } from "@/components/group-context";
import { Btn, fieldClass, Field } from "@/components/ui";
import { MEDITATIONS, type Meditation } from "@/lib/mm/meditations";

export const Route = createFileRoute("/_app/breathe")({ component: MotivationPage });

const CATEGORIES = [
  ["mind", "Мышление и цели"],
  ["money", "Деньги и бизнес"],
  ["habits", "Привычки"],
  ["relations", "Отношения"],
  ["health", "Здоровье"],
] as const;

function MotivationPage() {
  const { state, pending, markBook, addWin, reactWin, logBreath, saveBook } = useGroup();
  const active = state?.active;
  const [current, setCurrent] = useState<Meditation | null>(null);
  const [section, setSection] = useState<"breath" | "books" | "wins" | "shelf">("breath");
  const [win, setWin] = useState("");
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [about, setAbout] = useState("");
  const [category, setCategory] = useState("mind");
  if (!active || !state) return null;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-display text-3xl text-pine">Мотивация</h1>
        <p className="mt-1 text-sm text-muted">Дыхание, книги, мысль дня и победы своего круга.</p>
      </div>
      <blockquote className="card p-4">
        <p className="font-display text-xl text-pine">«{active.quote.body}»</p>
        <p className="mt-2 text-sm text-muted">{active.quote.author}</p>
      </blockquote>
      <div className="grid grid-cols-2 gap-2">
        {(
          [
            ["breath", "Дыхание"],
            ["books", "Книги"],
            ["wins", "Победы"],
            ["shelf", "Полка"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={`min-h-11 rounded-2xl px-3 text-sm font-semibold ${section === id ? "bg-pine text-cream" : "bg-paper text-ink border border-line"}`}
            onClick={() => setSection(id)}
          >
            {label}
          </button>
        ))}
      </div>
      {section === "breath" ? (
        <ul className="space-y-3">
          {MEDITATIONS.map((item) => (
            <li key={item.id}>
              <button type="button" className="card w-full p-4 text-left" onClick={() => setCurrent(item)}>
                <div className="flex items-baseline justify-between gap-3">
                  <h2 className="font-display text-xl text-pine">{item.title}</h2>
                  <span className="text-sm text-gold-deep tabular-nums">{item.minutes}</span>
                </div>
                <p className="mt-1 text-sm text-muted">{item.blurb}</p>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {section === "books" ? (
        <div className="space-y-4">
          {CATEGORIES.map(([id, label]) => {
            const books = active.books.filter((book) => book.category === id);
            if (!books.length && state.me.platformRole !== "owner") return null;
            return (
              <section key={id} className="space-y-2">
                <h2 className="font-display text-xl text-pine">{label}</h2>
                {books.length === 0 ? <p className="text-sm text-muted">В этой полке пока пусто.</p> : null}
                <ul className="space-y-2">
                  {books.map((book) => (
                    <li key={book.id} className="card space-y-2 p-4">
                      <h3 className="font-display text-lg text-pine">{book.title}</h3>
                      <p className="text-sm text-muted">
                        {book.author}. {book.about}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <Btn tone={book.status === "want" ? "pine" : "ghost"} disabled={pending} onClick={() => void markBook(book.id, book.status === "want" ? "none" : "want")}>
                          Хочу прочитать
                        </Btn>
                        <Btn tone={book.status === "read" ? "pine" : "ghost"} disabled={pending} onClick={() => void markBook(book.id, book.status === "read" ? "none" : "read")}>
                          Прочитал
                        </Btn>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
          {state.me.platformRole === "owner" ? (
            <form
              className="card space-y-3 p-4"
              onSubmit={(event) => {
                event.preventDefault();
                void saveBook({ title, author, about, category }).then((res) => {
                  if (res.ok) {
                    setTitle("");
                    setAuthor("");
                    setAbout("");
                  }
                });
              }}
            >
              <h2 className="font-display text-xl text-pine">Добавить книгу</h2>
              <Field label="Название">
                <input value={title} onChange={(event) => setTitle(event.target.value)} className={fieldClass} required maxLength={80} />
              </Field>
              <Field label="Автор">
                <input value={author} onChange={(event) => setAuthor(event.target.value)} className={fieldClass} required maxLength={80} />
              </Field>
              <Field label="О чём, одной строкой">
                <input value={about} onChange={(event) => setAbout(event.target.value)} className={fieldClass} maxLength={160} />
              </Field>
              <Field label="Раздел">
                <select value={category} onChange={(event) => setCategory(event.target.value)} className={fieldClass}>
                  {CATEGORIES.map(([id, label]) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
                </select>
              </Field>
              <Btn type="submit" disabled={pending}>
                В список
              </Btn>
            </form>
          ) : null}
        </div>
      ) : null}
      {section === "wins" ? (
        <div className="space-y-3">
          <form
            className="card space-y-3 p-4"
            onSubmit={(event) => {
              event.preventDefault();
              void addWin(active.id, win).then((res) => {
                if (res.ok) setWin("");
              });
            }}
          >
            <Field label="Победа недели">
              <input value={win} onChange={(event) => setWin(event.target.value)} className={fieldClass} maxLength={280} required />
            </Field>
            <Btn type="submit" disabled={pending}>
              На стену
            </Btn>
          </form>
          {active.wins.length === 0 ? <p className="card p-4 text-sm text-muted">Стена пока чистая. Первая победа задаёт тон.</p> : null}
          <ul className="space-y-2">
            {active.wins.map((item) => (
              <li key={item.id} className="card p-4">
                <p className="text-sm text-muted">{item.authorName}</p>
                <p className="text-ink">{item.body}</p>
                <button type="button" className="mt-2 min-h-11 text-sm font-semibold text-gold-deep" disabled={pending} onClick={() => void reactWin(active.id, item.id)}>
                  {item.mine ? "Убрать тепло" : "Тепло"} · {item.reactions}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {section === "shelf" ? (
        <div className="space-y-3">
          <BadgeShelf badges={active.badges} />
          <Btn
            tone="ghost"
            disabled={pending || !active.badges.some((badge) => badge.earned)}
            onClick={() => {
              const badge = active.badges.find((item) => item.earned);
              if (badge) void addWin(active.id, `Достижение: ${badge.title}`);
            }}
          >
            Поделиться на стене побед
          </Btn>
        </div>
      ) : null}
      {current ? (
        <BreathSession
          item={current}
          onClose={() => setCurrent(null)}
          onDone={() => {
            void logBreath(current.id);
          }}
        />
      ) : null}
    </div>
  );
}
