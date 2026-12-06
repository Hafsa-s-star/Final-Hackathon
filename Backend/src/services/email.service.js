import nodemailer from "nodemailer";

export async function sendVerificationEmail(to, verificationUrl) {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, SMTP_FROM } = process.env;
  if (!SMTP_HOST || !SMTP_PORT || !SMTP_USER || !SMTP_PASSWORD) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("Email verification is unavailable because SMTP is not configured.");
    }
    return false;
  }

  const transporter = nodemailer.createTransport({
    host: SMTP_HOST,
    port: Number(SMTP_PORT),
    secure: process.env.SMTP_SECURE === "true",
    auth: { user: SMTP_USER, pass: SMTP_PASSWORD },
  });
  await transporter.sendMail({
    from: SMTP_FROM || SMTP_USER,
    to,
    subject: "Verify your Sahulat email",
    text: `Verify your Sahulat account using this link: ${verificationUrl}`,
    html: `<p>Verify your Sahulat account:</p><p><a href="${verificationUrl}">Verify email</a></p>`,
  });
  return true;
}
