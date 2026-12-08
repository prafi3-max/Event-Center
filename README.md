# EventCenter

EventCenter is a static multi-page event planning web application powered by HTML, CSS, Vanilla JavaScript, and Supabase.

## Folder Structure

```text
Event-Center/
├── index.html                        # Public landing page
├── robots.txt                        # Search engine directives
├── sitemap.xml                       # Sitemap for all public pages
├── package.json                      # Local run & validation scripts
├── scripts/
│   ├── server.mjs                    # Zero-dependency Node.js static dev server
│   └── check-project.mjs             # Syntax & broken-link validator
├── assets/
│   ├── css/
│   │   └── style.css                 # Shared base stylesheet
│   ├── js/
│   │   ├── supabase-client.js        # Shared Supabase config, client & path helper
│   │   └── auth.js                   # Login, signup, OTP & logout handlers
│   └── images/
│       └── services/                 # Extracted service card & hero PNG images
└── pages/
    ├── auth/
    │   ├── auth.html                 # Login / Signup / OTP verification
    │   └── signup.html               # Standalone signup page
    ├── dashboard/
    │   ├── dashboard.html            # Customer service dashboard
    │   ├── my-bookings.html          # Customer bookings viewer
    │   ├── admin-dashboard.html      # Admin booking management panel
    │   └── event-manager-dashboard.html # Event manager request panel
    └── services/
        ├── venue.html                # Venue booking
        ├── catering.html             # Catering booking
        ├── transport.html            # Transport booking
        ├── dj.html                   # DJ & Music booking
        ├── decoration.html           # Decoration booking
        ├── makeup.html               # Makeup & Beauty booking
        ├── mehendi.html              # Mehendi booking
        ├── photography.html          # Photography booking
        ├── event-manager.html        # Dedicated event manager requests
        └── rooms.html                # Guest room booking
```

## Running Locally

Requires Node.js (v18+ recommended, zero external npm packages required):

```bash
npm start
```

Then open [http://127.0.0.1:3000/](http://127.0.0.1:3000/) in your browser.

To run syntax and link integrity checks:

```bash
npm run check
```
