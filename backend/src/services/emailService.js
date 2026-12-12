const nodemailer = require("nodemailer");

let transporterPromise = null;

// create Ethereal mockmail transporter（no need for real mail）
async function getTransporter() {
  if (!transporterPromise) {
    transporterPromise = (async () => {
      // env account
      if (process.env.ETHEREAL_USER && process.env.ETHEREAL_PASS) {
        return nodemailer.createTransport({
          host: "smtp.ethereal.email",
          port: 587,
          secure: false,
          auth: {
            user: process.env.ETHEREAL_USER,
            pass: process.env.ETHEREAL_PASS,
          },
        });
      }

      // temp test account
      const testAccount = await nodemailer.createTestAccount();
      console.log("Mock Email Account ready:", testAccount.user);
      return nodemailer.createTransport({
        host: "smtp.ethereal.email",
        port: 587,
        secure: false,
        auth: {
          user: testAccount.user,
          pass: testAccount.pass,
        },
      });
    })();
  }
  return transporterPromise;
}

async function sendBookingConfirmationEmail(bookingDetails) {
  const {
    customer_email,
    booking_id,
    movie_title,
    city,
    hall_name,
    start_time,
    seats,
    total_amount,
  } = bookingDetails;

  // skip walkin-mail
  if (!customer_email || customer_email === "walkin@riocinema.local") {
    return null;
  }

  const transporter = await getTransporter();
  const seatList = (seats || [])
    .map((s) =>
      Number(s.row_number) === 0
        ? `Accessibility · W${s.seat_number}`
        : `Row ${s.row_number} - Seat ${s.seat_number}`,
    )
    .join(", ");

  const formattedTime = new Intl.DateTimeFormat("en-FI", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(start_time));

  const info = await transporter.sendMail({
    from: '"Rio Cinema" <tickets@riocinema.fi>',
    to: customer_email,
    subject: `Your Rio Cinema Tickets — ${movie_title} (#${booking_id})`,
    html: `
      <div style="font-family: sans-serif; max-width: 520px; margin: 0 auto; padding: 20px; border: 1px solid #ddd; border-radius: 8px;">
        <h2 style="color: #b48a3e; margin-top: 0;">Booking Confirmed!</h2>
        <p>Thank you for choosing <strong>Rio Cinema</strong>. Here are your ticket details:</p>
        <hr style="border: none; border-top: 1px solid #eee;" />
        <p><strong>Booking ID:</strong> #${booking_id}</p>
        <p><strong>Movie:</strong> ${movie_title}</p>
        <p><strong>Cinema:</strong> ${city} · ${hall_name}</p>
        <p><strong>Showtime:</strong> ${formattedTime}</p>
        <p><strong>Seats:</strong> ${seatList}</p>
        <p><strong>Total Paid:</strong> €${Number(total_amount).toFixed(2)}</p>
        <hr style="border: none; border-top: 1px solid #eee;" />
        <p style="font-size: 12px; color: #777;">Please show this confirmation at the entrance. Enjoy the movie!</p>
      </div>
    `,
  });

  const previewUrl = nodemailer.getTestMessageUrl(info);
  console.log(` [Mock Email Sent] To: ${customer_email}`);
  console.log(` [Preview URL]: ${previewUrl}`);
  return previewUrl;
}

async function sendWaitlistAvailabilityEmail({
  customer_email,
  showtime_id,
  movie_title,
  city,
  hall_name,
  start_time,
}) {
  if (!customer_email || customer_email === "walkin@riocinema.local") {
    return null;
  }

  const transporter = await getTransporter();
  const clientUrl = (process.env.CLIENT_URL || "http://localhost:5173").replace(
    /\/+$/,
    "",
  );
  const seatMapUrl = `${clientUrl}/seats/${showtime_id}`;

  const formattedTime = new Intl.DateTimeFormat("en-FI", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(start_time));

  const info = await transporter.sendMail({
    from: '"Rio Cinema" <tickets@riocinema.fi>',
    to: customer_email,
    subject: `Seat Available Now — ${movie_title}`,
    html: `
      <div style="font-family: sans-serif; max-width: 520px; margin: 0 auto; padding: 20px; border: 1px solid #ddd; border-radius: 8px;">
        <h2 style="color: #b48a3e; margin-top: 0;">A Seat Just Opened Up!</h2>
        <p>Good news — a seat is now available for the screening you joined the waiting list for:</p>
        <hr style="border: none; border-top: 1px solid #eee;" />
        <p><strong>Movie:</strong> ${movie_title}</p>
        <p><strong>Cinema:</strong> ${city} · ${hall_name}</p>
        <p><strong>Showtime:</strong> ${formattedTime}</p>
        <hr style="border: none; border-top: 1px solid #eee;" />
        <p>Seats are first-come, first-served:</p>
        <p>
          <a href="${seatMapUrl}" style="display: inline-block; padding: 10px 18px; background: #e3b757; color: #111; text-decoration: none; font-weight: 600; border-radius: 4px;">
            Book Your Seat Now
          </a>
        </p>
      </div>
    `,
  });

  const previewUrl = nodemailer.getTestMessageUrl(info);
  console.log(` [Waitlist Email Sent] To: ${customer_email}`);
  console.log(` [Preview URL]: ${previewUrl}`);
  return previewUrl;
}

module.exports = {
  sendBookingConfirmationEmail,
  sendWaitlistAvailabilityEmail,
};