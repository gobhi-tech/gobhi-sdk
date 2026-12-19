const EMAILS = [
  `From: Priya Nair <priya@northwind.io>
Subject: Contract redlines due today by 5pm
Body: Hi, legal needs your sign-off on the redlines before 5pm today or the Northwind deal slips a week. Can you confirm?`,
  `From: Stripe <receipts@stripe.com>
Subject: Your receipt from Acme Hosting (#2093-4411)
Body: Amount paid: $49.00. Paid on Dec 18. This is a receipt for your records.`,
  `From: Product Weekly <hello@productweekly.news>
Subject: This week in product: 7 onboarding teardowns
Body: Read the latest issue. Unsubscribe any time.`,
  `From: Marcus Lee <marcus@talentbridge.co>
Subject: Quick intro? Staff engineer role at a Series B
Body: Hope you are well. I am recruiting for a staff engineer. Worth a 15 minute chat next month?`,
  `From: Dana Whitfield <dana@yourcompany.com>
Subject: Can you review the Q4 budget before tomorrow's meeting?
Body: I need your comments on the Q4 budget sheet before the 9am leadership meeting tomorrow.`,
  `From: Omar Haddad <omar@vendorco.com>
Subject: Re: Invoice 4471 - still waiting on your approval
Body: Following up again. This invoice is 12 days past due. Please approve it so we can release the shipment.`,
  `From: Claim Center <winner@prize-reward.biz>
Subject: You have been selected! Claim your $1,000 gift card
Body: Click this link in the next 10 minutes to claim your prize before it expires.`,
  `From: GitHub <notifications@github.com>
Subject: [gobhi/api] Review requested: Fix chat resume after reconnect (#318)
Body: Sam Okafor requested your review on this pull request.`,
  `From: Team Events <events@yourcompany.com>
Subject: Offsite agenda and travel details
Body: The offsite is in three weeks. Agenda and hotel details are attached. No action needed yet.`,
  `From: AWS Billing <no-reply@aws.amazon.com>
Subject: Billing alert: spend is 140% of your monthly budget
Body: Your account has exceeded the budget threshold you set. Review usage to avoid unexpected charges.`,
  `From: Harbor Lofts <office@harborlofts.com>
Subject: December rent payment received
Body: We received your payment of $2,400. Thank you.`,
  `From: Elena Ruiz <elena@brightcart.shop>
Subject: Checkout is down for all our customers
Body: Since this morning our checkout returns a 500 error from your API. We are losing orders. Please look right now.`,
];

/** Emails separated by a line containing three dashes. */
export const SAMPLE_EMAILS = EMAILS.join("\n---\n");
