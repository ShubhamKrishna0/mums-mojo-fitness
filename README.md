# Mum's Mojo Fitness

I built the events and booking experience for **Moms Fitness Mojo**, a fitness and wellness community. Families can discover events, reserve spots together, and pay online. Organizers can monitor attendance, manage waitlists, and reconcile bookings and refunds.

[**Visit the live Moms Fitness Mojo website**](https://momsfitnessmojo.com/)

## Case study · MFM Family Diwali Gala 2026

I organized the Diwali Gala, which generated **approximately ₹5 lakh in gross event revenue**. The event reached capacity, and the invitation directed additional guests to the waitlist. I used the platform across the event, from sharing the invitation through managing bookings and reviewing collections.

### 1. Invitation and waitlist

The invitation showed the venue, ticket prices by age group, and live availability. Guests could share it, add the gala to their calendars, or join the waitlist once the event filled.

[![Diwali Gala invitation with ticket tiers, a fully booked status, and a join waitlist button](docs/screenshots/diwali-gala-invitation.webp)](docs/screenshots/diwali-gala-invitation.webp)

### 2. Event details and family checkout

| Event details | Family checkout |
| --- | --- |
| [![Diwali Gala detail page with photos, attendance, ticket tiers, and a payment prompt](docs/screenshots/diwali-gala-event-details.webp)](docs/screenshots/diwali-gala-event-details.webp) | [![Diwali Gala checkout showing the attendee selection, ticket subtotal, Stripe fee, and total payable](docs/screenshots/diwali-gala-checkout.webp)](docs/screenshots/diwali-gala-checkout.webp) |
| Guests could review pricing and capacity, check their booking status, and resume a pending payment. | Families could add attendees to one reservation and review the ticket subtotal, processing fee, and total before paying. |

### 3. Booking operations and reporting

I used the admin view to track bookings by family, review collections and outstanding balances, and see which cancellations needed refund follow-up. The dashboard also supports Excel exports. This snapshot shows booking balances in USD, with card processing fees excluded.

[![Bookings and Refunds dashboard showing aggregate family bookings, attendance, collections, balances, and refunds](docs/screenshots/diwali-gala-admin.webp)](docs/screenshots/diwali-gala-admin.webp)

## Engineering decisions

| Problem | How I handled it | Code |
| --- | --- | --- |
| Families competing for the last spots | Firestore transactions place seat holds during checkout. Expired holds are reconciled with the payment provider before seats are released. | [Seat reservations](functions/src/services/seatReservations.ts) |
| Retried or delayed payments | Server-side Stripe settlement verifies the payment and records the booking. Confirmation notifications are sent only after a paid RSVP has settled. | [Stripe settlement](functions/src/stripe.ts) · [RSVP notifications](functions/src/services/rsvpNotifications.ts) |
| Seats reopening at a full event | Waitlist promotion checks available capacity and existing checkout holds before offering spots to another family. | [Waitlist promotion](functions/src/autoPromotionService.ts) |
| SMS failures during event operations | A separate SMS queue uses quiet hours, bounded retries, and delivery checks so a provider failure does not interrupt other notifications. | [Event SMS queue](functions/src/services/eventSmsQueue.ts) |
| Tracking money after checkout | Admins can review booking and refund states alongside collected and outstanding amounts. Purchase records preserve fee details for reporting. | [Bookings dashboard](src/components/admin/bookings/BookingsDashboard.tsx) · [Stripe fee records](functions/src/services/stripeSettlement.ts) |

The emulator tests cover simultaneous checkouts for the last seat, waitlist offers during active holds, and duplicate RSVP notifications under retries. [Seat reservation tests](tests/rules/seat-reservations.test.ts) · [RSVP notification tests](tests/rules/rsvp-notifications.test.ts)

## Community features

The platform also includes local event discovery, photo galleries, member stories, and community sponsorships. I built the partner flyer viewer with full-size viewing, zoom, and keyboard controls.

<details>
<summary>View community site screenshots</summary>

[![Moms Fitness Mojo homepage with a community photo and event links](docs/screenshots/home.webp)](docs/screenshots/home.webp)

| Event discovery | Community partners |
| --- | --- |
| [![Event cards with date, format, and price filters](docs/screenshots/events.webp)](docs/screenshots/events.webp) | [![Local chapter interest form and community partner flyers](docs/screenshots/community-partners.webp)](docs/screenshots/community-partners.webp) |

| Community milestones | Moms' Voices |
| --- | --- |
| [![Community milestones showing membership and locations](docs/screenshots/community-milestones.webp)](docs/screenshots/community-milestones.webp) | [![Moms' Voices carousel with member testimonials](docs/screenshots/member-stories.webp)](docs/screenshots/member-stories.webp) |

</details>

## Tech stack

React, TypeScript, and Vite for the web app. Firebase Cloud Functions, Firestore, and Storage for the backend. Stripe for card payments.

## Run locally

Use Node.js 22 and a JDK for the Firebase emulators.

```sh
npm ci
npm ci --prefix functions
npm run build --prefix functions
cp .env.example .env.local
npm run emulators
```

In a second terminal, run `npm run dev` and open the local URL printed by Vite. The emulator project starts with an empty database.

For a hosted setup, configure your own Firebase web app in `.env.local` and set `VITE_USE_EMULATORS=false`. Set `APP_ORIGIN` to the hosted web origin in the Functions environment. Payments, SMS, and email require your own provider credentials. For Zelle, configure the recipient, receipt email, and payment QR URL.

## Build and test

```sh
npm run build
npm run test:run
npm run build --prefix functions
npm test --prefix functions
npm run test:rules
```
