# clinic-queue

[![CI](https://github.com/Dineshsoni02/clinic-queue/actions/workflows/ci.yml/badge.svg)](https://github.com/Dineshsoni02/clinic-queue/actions/workflows/ci.yml)

In a walk-in clinic, nobody knows when it is their turn. So everyone sits in a crowded room and asks
at the desk every ten minutes, and people who step out lose their place.

This app is for the receptionist of a clinic with one to three doctors, and for the patients who wait
there. The reception types a name and gets a number and a QR code. The page behind the code shows how
many people are ahead, a time range such as "between 11:30 and 12:05", and when to be back. It needs
no app and no login, and it updates by itself.

![The reception: a form for new patients, and one column for each doctor](docs/reception.png)

![Two phones and the screen in the waiting room](docs/phones-and-waiting-room.png)

## Try it

You need Docker and Node.js 22.18 or newer.

```sh
git clone https://github.com/Dineshsoni02/clinic-queue.git
cd clinic-queue
npm ci
docker compose up -d --wait
npm run setup
npm run build
npm run demo
npm start
```

`setup` writes `.env` with a random PIN and creates the tables. `demo` loads a synthetic morning and prints
the links to all screens. Open a phone link next to the doctor's screen, and press "Next patient".

The doctors are in `clinic.json`. For real phones, set `PUBLIC_URL` in `.env` to the address of the
computer. `npm test` runs the tests of the rules and the database, and `npm run test:e2e` opens all screens
in Chrome with two server processes behind them.

## How it works

**The queue** is a pure function in [`rules.ts`](src/queue/rules.ts): the queue and an event go in, the new
queue or a reason to refuse comes out. "Next" says which patient the doctor saw, so two people who press it
at once cannot skip anyone. Each action has an id, so sending it twice counts once.

**Live updates.** An action stores its event and sends a Postgres `NOTIFY` in one transaction, under a lock
that all server processes share. Every process
[listens first and then reads](https://www.postgresql.org/docs/current/sql-listen.html), and sends the
complete state to its screens as a server-sent event.

**No old state.** A page that comes back from the background starts a new stream, which begins with the
current state. Without a connection, the phone only talks about the past: "At 10:42, 3 people were ahead
of you". See [`live-connection.ts`](src/screens/live-connection.ts).

**The expected time** comes from playing the rest of the day 400 times with the lengths of the doctor's
last visits, in [`expected-time.ts`](src/queue/expected-time.ts). The screens show the middle 80 percent.
A new doctor starts with the usual length from `clinic.json`, because averages go
[from 48 seconds in Bangladesh to 22.5 minutes in Sweden](https://doi.org/10.1136/bmjopen-2017-017902).

**Privacy.** Names are only on screens that need the PIN. After midnight they are deleted, together with the
patients' links. A link contains 128 random bits.

## Results

`npm run measure` plays 3,000 synthetic clinic days, and compares the first time range of each patient with
the call. The synthetic visits take 9.25 minutes on average, with a standard deviation of 5.4 minutes. In
[a study of real ones in England](https://doi.org/10.3399/bjgp16X687733), it was 10.4 and 4.8. The
estimator does not know this distribution, how fast the doctor is that day, or who will be urgent or
missing. Its settings were chosen on other days than these.

|                                                         | Ordinary days | Rough days |
| ------------------------------------------------------- | ------------: | ---------: |
| Patients                                                |       131,054 |    128,390 |
| Average wait                                            |      55.6 min |   56.4 min |
| Called within the range, which claims 80 %              |        81.2 % |     72.6 % |
| Average width of the range                              |      43.6 min |   42.6 min |
| Average error, middle of the range                      |      14.2 min |   18.9 min |
| Average error, "people ahead times average"             |      16.6 min |   19.8 min |
| Miss the call when back 10 minutes before the range     |         1.7 % |      2.0 % |
| Miss the call when back 10 minutes before the usual one |        20.5 % |     15.8 % |

As a single time, this is only a little better than the usual formula, which knows the planned breaks
here too. The range is what helps: people who go out miss their call far less often. The price is that
they spend 45 % of the wait elsewhere instead of 72 %. On rough days, with about twice the no-shows and
changes of pace and three times the unplanned breaks, the range promises more than it keeps.

## Limits

- Nobody uses it yet. All results are from synthetic days, and a real clinic will be different.
- The page cannot ring. Patients have to look at it, because there is no SMS or WhatsApp.
- There are no appointments, payments, medical records or several clinics.
- The staff share one PIN, so the log does not say who did what. Ten wrong PINs lock the sign-in for
  everyone for up to five minutes.
- On plain http, others in the same network could read names and the PIN. Put a proxy with https in
  front of it.
- A patient who changes the doctor needs a new number.

## Similar tools

[FQM](https://github.com/mrf345/FQM) is open source, prints tickets and announces them by voice.
[OpenMRS](https://github.com/openmrs/openmrs-esm-patient-management) has queues inside a system for medical
records. [Qminder](https://www.qminder.com/) is a commercial service with SMS and appointments. This
project only does the queue of one small clinic, gives a range instead of one time, and forgets the names
every night.
