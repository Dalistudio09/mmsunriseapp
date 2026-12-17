import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useGroup } from "@/components/group-context";
import { useOpenMeeting } from "@/components/shell";
import { Btn, fieldClass, Field } from "@/components/ui";
import { formatWhen, hoursUntil, twoGisUrl } from "@/lib/mm/format";
import { openExternal } from "@/lib/mm/telegram";
import type { Meeting } from "@/lib/mm/types";

export const Route = createFileRoute("/_app/meetings")({ component: MeetingsPage });

function MeetingsPage() {
  const { state, pending, createMeeting, deleteMeeting, createPlace, deletePlace, setReminders } = useGroup();
  const openMeeting = useOpenMeeting();
  const active = state?.active;
  const [title, setTitle] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [placeId, setPlaceId] = useState("");
  const [notes, setNotes] = useState("");
  const [format, setFormat] = useState<"offline" | "online" | "mixed">("offline");
  const [joinUrl, setJoinUrl] = useState("");
  const [repeat, setRepeat] = useState<"once" | "weekly" | "biweekly">("weekly");
  const [seatMinutes, setSeatMinutes] = useState("15");
  const [seatA, setSeatA] = useState("");
  const [seatB, setSeatB] = useState("");
  const [placeName, setPlaceName] = useState("");
  const [address, setAddress] = useState("");
  const [lat, setLat] = useState("");
  const [lng, setLng] = useState("");
  if (!state || !active) return null;

  const now = Date.now();
  const upcoming = active.meetings.filter((meeting) => new Date(meeting.startsAt).getTime() >= now - 60 * 60 * 1000);
  const past = active.meetings.filter((meeting) => new Date(meeting.startsAt).getTime() < now - 60 * 60 * 1000);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-display text-3xl text-pine">Встречи</h1>
        <p className="mt-1 text-sm text-muted">Формат, повтор и горячий стул. Место по-прежнему открывается в 2ГИС.</p>
      </div>
      {active.role === "curator" ? (
        <section className="card flex items-center justify-between gap-3 p-4">
          <p className="text-sm text-ink">Напоминания: середина недели, за сутки и за час.</p>
          <Btn tone={active.remindersOn ? "ghost" : "pine"} disabled={pending} onClick={() => void setReminders(active.id, !active.remindersOn)}>
            {active.remindersOn ? "Вкл" : "Выкл"}
          </Btn>
        </section>
      ) : null}
      {active.role === "curator" ? (
        <form
          className="card space-y-3 p-4"
          onSubmit={(event) => {
            event.preventDefault();
            void createMeeting({
              groupId: active.id,
              title,
              startsAt,
              placeId,
              notes,
              format,
              joinUrl,
              repeat,
              seatMinutes: Number(seatMinutes) || 15,
              hotSeats: [seatA, seatB].filter(Boolean),
            }).then((res) => {
              if (res.ok) setTitle("");
            });
          }}
        >
          <h2 className="font-display text-xl text-pine">Назначить</h2>
          <Field label="Название">
            <input value={title} onChange={(event) => setTitle(event.target.value)} className={fieldClass} required maxLength={80} />
          </Field>
          <Field label="Когда">
            <input value={startsAt} onChange={(event) => setStartsAt(event.target.value)} type="datetime-local" className={fieldClass} required />
          </Field>
          <Field label="Формат">
            <select value={format} onChange={(event) => setFormat(event.target.value as typeof format)} className={fieldClass}>
              <option value="offline">Офлайн</option>
              <option value="online">Онлайн</option>
              <option value="mixed">Смешанный</option>
            </select>
          </Field>
          {format !== "online" ? (
            <Field label="Место из списка">
              <select value={placeId} onChange={(event) => setPlaceId(event.target.value)} className={fieldClass}>
                <option value="">Без места</option>
                {active.places.map((place) => (
                  <option key={place.id} value={place.id}>
                    {place.name}
                  </option>
                ))}
              </select>
            </Field>
          ) : null}
          {format !== "offline" ? (
            <Field label="Ссылка на встречу">
              <input value={joinUrl} onChange={(event) => setJoinUrl(event.target.value)} className={fieldClass} placeholder="https://" maxLength={300} />
            </Field>
          ) : null}
          <Field label="Повтор">
            <select value={repeat} onChange={(event) => setRepeat(event.target.value as typeof repeat)} className={fieldClass}>
              <option value="once">Разово</option>
              <option value="weekly">Каждую неделю</option>
              <option value="biweekly">Каждые 2 недели</option>
            </select>
          </Field>
          <Field label="Минут на горячий стул">
            <input value={seatMinutes} onChange={(event) => setSeatMinutes(event.target.value)} inputMode="numeric" className={fieldClass} />
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Стул 1">
              <PersonSelect value={seatA} onChange={setSeatA} />
            </Field>
            <Field label="Стул 2">
              <PersonSelect value={seatB} onChange={setSeatB} />
            </Field>
          </div>
          <Field label="Заметка">
            <input value={notes} onChange={(event) => setNotes(event.target.value)} className={fieldClass} maxLength={300} />
          </Field>
          <Btn type="submit" disabled={pending}>
            Поставить в календарь
          </Btn>
        </form>
      ) : null}
      {upcoming.length === 0 ? <p className="card p-4 text-sm text-muted">Впереди встреч нет.</p> : null}
      <ul className="space-y-3">
        {upcoming.map((meeting) => (
          <li key={meeting.id} className="card space-y-2 p-4">
            <h2 className="font-display text-xl text-pine">{meeting.title}</h2>
            <p className="text-sm text-ink">{formatWhen(meeting.startsAt)}</p>
            <p className="text-sm text-muted">{formatLabel(meeting)}</p>
            {meeting.placeName ? <p className="text-sm text-muted">{meeting.placeName}</p> : null}
            <div className="flex flex-wrap gap-2">
              <Btn onClick={() => openMeeting(meeting.id)}>Открыть встречу</Btn>
              {meeting.joinUrl && meeting.format !== "offline" ? (
                <Btn
                  tone="gold"
                  disabled={!(hoursUntil(meeting.startsAt) <= 10 / 60 && hoursUntil(meeting.startsAt) > -3)}
                  onClick={() => openExternal(meeting.joinUrl!)}
                >
                  Подключиться
                </Btn>
              ) : null}
              {active.role === "curator" ? (
                <button type="button" className="min-h-11 px-2 text-sm text-muted" disabled={pending} onClick={() => void deleteMeeting(active.id, meeting.id)}>
                  Снять
                </button>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
      {past.length ? (
        <details className="card p-4">
          <summary className="min-h-11 cursor-pointer font-medium text-pine">Прошедшие · {past.length}</summary>
          <ul className="mt-3 space-y-3">
            {past.map((meeting) => {
              const came = active.presence.filter((item) => item.meetingId === meeting.id);
              const notesFor = active.seatNotes.filter((item) => item.meetingId === meeting.id);
              return (
                <li key={meeting.id} className="text-sm text-ink">
                  <p className="font-medium">{meeting.title}</p>
                  <p className="text-muted">
                    {formatWhen(meeting.startsAt)} · были {came.length} · стул {names(active, meeting.hotSeats)}
                  </p>
                  {notesFor.slice(0, 2).map((note) => (
                    <p key={note.id} className="text-muted">
                      {note.body}
                    </p>
                  ))}
                </li>
              );
            })}
          </ul>
        </details>
      ) : null}
      <section className="space-y-3">
        <h2 className="font-display text-2xl text-pine">Места</h2>
        <form
          className="card space-y-3 p-4"
          onSubmit={(event) => {
            event.preventDefault();
            void createPlace({ groupId: active.id, name: placeName, address, lat, lng }).then((res) => {
              if (res.ok) {
                setPlaceName("");
                setAddress("");
                setLat("");
                setLng("");
              }
            });
          }}
        >
          <Field label="Название">
            <input value={placeName} onChange={(event) => setPlaceName(event.target.value)} className={fieldClass} required maxLength={80} />
          </Field>
          <Field label="Адрес">
            <input value={address} onChange={(event) => setAddress(event.target.value)} className={fieldClass} maxLength={160} />
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Широта">
              <input value={lat} onChange={(event) => setLat(event.target.value)} inputMode="decimal" className={fieldClass} placeholder="49.80" />
            </Field>
            <Field label="Долгота">
              <input value={lng} onChange={(event) => setLng(event.target.value)} inputMode="decimal" className={fieldClass} placeholder="73.10" />
            </Field>
          </div>
          <Btn type="submit" tone="ghost" disabled={pending}>
            Предложить место
          </Btn>
        </form>
        {active.places.length === 0 ? <p className="text-sm text-muted">Мест пока нет.</p> : null}
        <ul className="space-y-3">
          {active.places.map((place) => (
            <li key={place.id} className="card p-4">
              <h3 className="font-display text-xl text-pine">{place.name}</h3>
              {place.address ? <p className="text-sm text-ink">{place.address}</p> : null}
              <div className="mt-3 flex flex-wrap gap-2">
                <Btn tone="gold" onClick={() => openExternal(twoGisUrl(place))}>
                  Открыть в 2ГИС
                </Btn>
                {active.role === "curator" ? (
                  <button type="button" className="min-h-11 px-2 text-sm text-muted" disabled={pending} onClick={() => void deletePlace(active.id, place.id)}>
                    Убрать
                  </button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function PersonSelect({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { state } = useGroup();
  const members = state?.active?.members ?? [];
  return (
    <select value={value} onChange={(event) => onChange(event.target.value)} className={fieldClass}>
      <option value="">Никто</option>
      {members.map((member) => (
        <option key={member.userId} value={member.userId}>
          {member.displayName}
        </option>
      ))}
    </select>
  );
}

function formatLabel(meeting: Meeting) {
  const format = meeting.format === "online" ? "онлайн" : meeting.format === "mixed" ? "смешанная" : "офлайн";
  const repeat = meeting.repeat === "weekly" ? "каждую неделю" : meeting.repeat === "biweekly" ? "раз в две недели" : "разово";
  return `${format} · ${repeat}`;
}

function names(active: { members: { userId: string; displayName: string }[] }, ids: string[]) {
  if (!ids.length) return "не назначен";
  return ids.map((id) => active.members.find((member) => member.userId === id)?.displayName ?? "участник").join(", ");
}
