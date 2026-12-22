# Mum's Mojo Fitness

A portfolio edition of **Moms Fitness Mojo**, a fitness and wellness community web app I developed with Vikas Agarwal. Members can discover local events, RSVP for their families, browse photo galleries, and share community stories. Organizers can track bookings, manage waitlists, and send event updates.

[**Visit the live Moms Fitness Mojo website**](https://momsfitnessmojo.com/)

[![Moms Fitness Mojo homepage with a community photo, event links, and an introduction to the founder](docs/screenshots/home.webp)](docs/screenshots/home.webp)

## My contributions

- **Events and RSVP.** Redesigned the event discovery experience and improved family RSVP and booking flows.
- **Event notifications.** Added SMS retries and quiet hours, and isolated SMS delivery from other notification channels.
- **Partner flyer viewer.** Built an image viewer that lets members open, zoom, and navigate partner flyers with the keyboard from the homepage and sponsors page.

This public repository includes the shared application and my partner flyer update. The screenshots below show the live community site.

## Inside the app

| Events and RSVPs | Community partners |
| --- | --- |
| [![Event cards with date, format, and price filters, plus RSVP controls](docs/screenshots/events.webp)](docs/screenshots/events.webp) | [![Local chapter interest form beside community partner flyers](docs/screenshots/community-partners.webp)](docs/screenshots/community-partners.webp) |
| Browse and filter events, check pricing and capacity, and open the RSVP flow. | Explore sponsors, open their flyers at full size, or express interest in starting a local group. |

| Community milestones | Moms' Voices |
| --- | --- |
| [![Community milestones highlighting when the group started, membership, and locations](docs/screenshots/community-milestones.webp)](docs/screenshots/community-milestones.webp) | [![Moms' Voices carousel with member testimonials](docs/screenshots/member-stories.webp)](docs/screenshots/member-stories.webp) |
| See where the community is active and how it has grown. | Read member testimonials about fitness, friendship, and support. |

## Tech stack

React, TypeScript, and Vite power the web app. The backend uses Firebase Cloud Functions, Firestore, and Storage. Stripe handles card payments.

## Run locally

Use Node.js 22 and a JDK for the Firebase emulators.

```sh
npm ci
npm ci --prefix functions
npm run build --prefix functions
cp .env.example .env.local
npm run emulators
```

In a second terminal, run `npm run dev` and open the URL printed by Vite. The emulator project starts with an empty database.

For a hosted setup, configure your own Firebase web app in `.env.local` and set `VITE_USE_EMULATORS=false`. Set `APP_ORIGIN` to the hosted web origin in the Functions environment. Payments, SMS, and email require your own provider credentials. For Zelle, configure the recipient, receipt email, and payment QR URL.

## Build and test

```sh
npm run build
npm run test:run
npm run build --prefix functions
npm test --prefix functions
npm run test:rules
```
