# FitCoach AI

A browser-based workout tracker with a Node.js API and SQLite storage. Start a camera or manual session, choose a rep and set target, and finish to save it. Completed sets have a 30-second rest. Each routine button configures one exercise.

## Run locally

Install Node.js 24 or later. From this directory run:

```sh
npm ci
npm start
```

Open http://localhost:3000. The server uses Node's bundled SQLite driver. Set APP_ORIGIN to your HTTPS origin (without trailing slash) for passkeys on custom domains. Run `npm test` to verify rep counting and API persistence. The server serves the current app from `public/`.

## Install and share on a phone

Send testers the HTTPS address of the running service. On Android, open it in Chrome and tap **Install FitCoach**. On iPhone, open it in Safari and choose **Share → Add to Home Screen**. The icon opens FitCoach in its own window. **Share app** shares the public home link. Testers can try a workout using **Explore workouts as guest**.

The service worker saves the offline screen. Workouts, sign-in and live coaching need a connection. For a temporary public beta, use a separate database directory, leave both Razorpay keys unset, and expose only that instance. A Cloudflare Quick Tunnel can serve the local port over HTTPS while the computer and tunnel stay running. Use a stable HTTPS address for ongoing installations, since changing origin creates a separate app and browser session.

## Deploy

Use a single Node service or Docker container with persistent storage and an HTTPS domain. For Node, set the runtime to Node 24, the start command to `npm start`, `NODE_ENV=production`, and `DATA_DIR` to your mounted disk path. The app honors the host's `PORT` and binds to all interfaces by default. Configure the readiness probe at `/health`.

For Docker on an HTTPS reverse-proxy host:

```sh
docker build -t fitcoach .
docker run -d --restart unless-stopped --name fitcoach -p 127.0.0.1:3000:3000 -v fitcoach-data:/app/data fitcoach
```

Forward HTTPS traffic from your domain to port 3000. The Docker image enables secure session cookies. Keep the volume across deployments. With a bind mount, give the container's node user write access. Back up the SQLite database using an online SQLite backup or snapshot the volume with the server stopped.

## Gym accounts and monthly platform fees

The opening screen lists registered gyms by name and area. A member chooses a gym, signs in and submits their name and optional contact details. Owners receive requests in their dashboard and approve or decline them. While the app is open, the inbox and application status refresh every eight seconds. Approval grants access to the gym's equipment, photos and linked workouts. A transfer keeps the previous membership until the new owner approves. Existing memberships carry over. Trainers can join with the owner's invite code.

The owner quote starts at ₹2,000 per month. Capacity of 51–150 members adds ₹500, capacity above 150 adds ₹1,000, and each machine unit adds ₹100. The total is capped at ₹5,000. Older gyms start with a capacity of 50. Member and trainer rates default to ₹199 and ₹249 and can be set through `FEE_MEMBER_INR` and `FEE_TRAINER_INR`.

Set server secrets `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` to enable owner checkout. Test-mode keys open test checkout. The owner opens checkout for the current Indian calendar month and pays on Razorpay. Opening checkout locks that month's quote. After payment, “Check payment status” verifies the amount directly with Razorpay and marks the invoice paid. The owner initiates each month's payment. Registration and membership approval are available while merchant setup is pending.

Owners can attach a photo and select a coached movement per equipment entry. Recognized names suggest a movement for the owner to confirm. The app stores a resized JPEG and serves it only to that gym's owner, linked trainers and approved members. A member can open a machine, see the reference photo, switch the animated guide between front and side views, and start camera tracking. Equipment without a matching movement appears as inventory only.

Body check-in is the first option on the home screen. Capture or choose a front-facing photo to check visible joints and approximate ankle spacing, or continue with manual measurements. Photo analysis runs on the device and the image is discarded. Height, weight, goal, equipment, experience and schedule are saved with the visitor's profile. Each weekly plan entry opens the corresponding session setup. Exercise demos include front and side views, playback and a rep scrubber.

## Camera tracking

Choose an exercise and follow its camera setup before starting. Each coached movement tracks a full rep cycle and one visible form detail, such as torso position on the seated chest press or thigh movement on the leg extension machine. A dashed reference appears for segment-tilt checks. Sustained deviations trigger a correction and completed reps receive feedback. Losing the required joints from view resets calibration. The journal stores the number of on-target and assessed reps. Camera angle and visibility affect these two-dimensional measurements.

Guest workouts belong to a 90-day browser cookie. Create an account in that browser to keep the existing workouts and sign in across devices. Clearing the cookie before registration loses access to guest history. Account passwords are salted and hashed using scrypt. The journal shows the latest 100 sessions.

Camera tracking loads a pinned MediaPipe Pose model from jsDelivr. It requires internet access, camera permission and HTTPS (or localhost). Video is processed in the browser. Saved workout records include exercise, time, session identifiers, rep and set totals, and aggregate form feedback. Manual counting also works when tracking is unavailable.


## Training and gym tools

The home screen shows your recent form, streak and routine. An unfinished workout can resume in the same browser tab after a refresh. Reminders run while the app is open. Hindi covers dashboard controls, quick answers and spoken coaching where the device has a Hindi voice. Quick answers use local rules and your plan. Camera estimates describe one alignment check per movement. The journal compares the latest 100 sessions. Recording is opt-in and local. Download clips before leaving the page.

Under Preferences, confirm your password to enroll a passkey. Use HTTPS or localhost. For production set APP_ORIGIN to the public origin. Passkey challenges and five-minute attendance links are held in memory on one instance. A restart invalidates outstanding challenges and attendance links. Print equipment QR codes from Manage gym, selecting a unit for each label. Members scan with their phone camera. Attendance and monthly receipt totals use Indian time. Membership payments are manually logged receipts, separate from platform checkout. A challenge invite shares names and active-day counts within the group.

Recovery check-ins and exercise notes are private to the account. The share action includes the recorded scores and notes. Use clinician-approved exercises and instructions. The app does not determine clearance or progress an injury plan.
