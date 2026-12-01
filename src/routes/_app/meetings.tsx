import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useGroup } from "@/components/group-context";
import { Btn, fieldClass, Field } from "@/components/ui";
import { formatWhen, twoGisUrl } from "@/lib/mm/format";
import { openExternal } from "@/lib/mm/telegram";

export const Route = createFileRoute("/_app/meetings")({ component: MeetingsPage });

function MeetingsPage() {
  const { state, pending, createMeeting, deleteMeeting, createPlace, deletePlace } = useGroup();
  const active = state?.active;
  const [title, setTitle] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [placeId, setPlaceId] = useState("");
  const [notes, setNotes] = useState("");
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
        <p className="mt-1 text-sm text-muted">Календарь круга и места. Точка открывается в 2ГИС.</p>
      </div>

      {active.role === "curator" ? (
        <form
          className="card space-y-3 p-4"
          onSubmit={(event) => {
            event.preventDefault();
            void createMeeting({ groupId: active.id, title, startsAt, placeId, notes }).then((res) => {
              if (res.ok) {
                setTitle("");
                setStartsAt("");
                setNotes("");
              }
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
          <li key={meeting.id} className="card p-4">
            <h2 className="font-display text-xl text-pine">{meeting.title}</h2>
            <p className="text-sm text-ink">{formatWhen(meeting.startsAt)}</p>
            {meeting.placeName ? <p className="text-sm text-muted">{meeting.placeName}</p> : null}
            {meeting.notes ? <p className="mt-2 text-sm text-ink">{meeting.notes}</p> : null}
            {active.role === "curator" ? (
              <button type="button" className="mt-2 min-h-11 text-sm text-muted" disabled={pending} onClick={() => void deleteMeeting(active.id, meeting.id)}>
                Снять
              </button>
            ) : null}
          </li>
        ))}
      </ul>
      {past.length ? (
        <details className="card p-4">
          <summary className="min-h-11 cursor-pointer font-medium text-pine">Прошедшие · {past.length}</summary>
          <ul className="mt-3 space-y-2">
            {past.map((meeting) => (
              <li key={meeting.id} className="text-sm text-muted">
                {meeting.title} · {formatWhen(meeting.startsAt)}
              </li>
            ))}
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
          <p className="text-xs text-muted">Координаты необязательны. Без них 2ГИС откроет поиск по названию.</p>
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
              <p className="text-xs text-muted">предложил {place.proposedByName}</p>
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
