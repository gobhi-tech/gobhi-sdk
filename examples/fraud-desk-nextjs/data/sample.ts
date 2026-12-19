const MESSAGES = [
  `From: Chase Security <alerts@chase-secure-login.co>
Subject: Your account is locked
Body: We detected unusual activity. Verify your password and card number within 2 hours at http://chase-secure-login.co/verify or your account will be closed.`,
  `From: Maya Chen <maya@yourcompany.com>
Subject: Lunch Thursday?
Body: Are you free Thursday at 12:30? I was thinking the ramen place near the office.`,
  `From: CEO Office <ceo.office1987@gmail.com>
Subject: Urgent task, keep confidential
Body: I am in a meeting and cannot talk. Buy five $200 gift cards for a client and send me the codes by reply. I will reimburse you today.`,
  `From: Nadia Okoye <nadia@globex.com>
Subject: Updated bank details for next invoice
Body: Hi, our bank changed. Please use the new account below for the invoice due Friday. Same company, new IBAN: GB29 NWBK 6016 1331 9268 19. Thanks, Nadia`,
  `From: Linear <notifications@linear.app>
Subject: GOB-482 was assigned to you
Body: Priya Nair assigned "Fix reconnect after dropped stream" to you.`,
  `From: Delivery Desk <support@dhl-parcel-track.info>
Subject: Parcel on hold, small fee required
Body: Your package could not be delivered. Pay a $1.99 redelivery fee here: http://dhl-parcel-track.info/pay`,
  `From: Gusto <noreply@gusto.com>
Subject: Your December payroll summary is ready
Body: Your payroll summary for the period ending Dec 15 is ready. Sign in to your Gusto account to view it.`,
  `From: Sam Okafor <sam.okafor@partnerlabs.io>
Subject: Can you send the signed W-9 today?
Body: Finance is closing the vendor file at 4pm. Please send the signed W-9 to this thread so we can pay the invoice.`,
  `From: Prize Desk <notify@lucky-draw-2026.top>
Subject: Congratulations, you won an iPhone
Body: Reply with your full name, address, and date of birth to receive your free iPhone. Offer ends tonight.`,
  `From: Angela Ruiz <angela@yourcompany.com>
Subject: Wire transfer approval
Body: Hi, I am traveling and cannot log in to the bank portal. Can you approve a $48,000 wire to the vendor account I am texting you? Please do not call, I am boarding.`,
];

/** Messages separated by a line containing three dashes. */
export const SAMPLE_MESSAGES = MESSAGES.join("\n---\n");
