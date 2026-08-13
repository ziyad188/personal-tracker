import asyncio
import logging
import smtplib
from email.message import EmailMessage

from app.core.config import settings

logger = logging.getLogger(__name__)


def _send_sync(
    *, smtp_host: str, from_email: str, to_email: str, subject: str, text_body: str, html_body: str
) -> None:
    message = EmailMessage()
    message["Subject"] = subject
    message["From"] = from_email
    message["To"] = to_email
    message.set_content(text_body)
    message.add_alternative(html_body, subtype="html")

    with smtplib.SMTP(smtp_host, settings.smtp_port, timeout=10) as client:
        if settings.smtp_use_tls:
            client.starttls()
        if settings.smtp_username and settings.smtp_password:
            client.login(settings.smtp_username, settings.smtp_password)
        client.send_message(message)


async def send_email(*, to_email: str, subject: str, text_body: str, html_body: str) -> bool:
    """Send an email via SMTP. Returns False (and logs) if not configured or delivery fails."""
    if not settings.smtp_host or not settings.smtp_from_email:
        logger.warning("smtp_not_configured", extra={"to": to_email, "subject": subject})
        return False

    try:
        await asyncio.to_thread(
            _send_sync,
            smtp_host=settings.smtp_host,
            from_email=settings.smtp_from_email,
            to_email=to_email,
            subject=subject,
            text_body=text_body,
            html_body=html_body,
        )
        return True
    except Exception:
        logger.exception("email_send_failed", extra={"to": to_email, "subject": subject})
        return False


async def send_password_reset_email(*, to_email: str, reset_url: str) -> bool:
    subject = "Reset your Personal Tracker password"
    text_body = (
        "We received a request to reset your Personal Tracker password.\n\n"
        f"Reset it here: {reset_url}\n\n"
        f"This link expires in {settings.password_reset_token_minutes} minutes. "
        "If you didn't request this, you can ignore this email."
    )
    html_body = f"""
    <div style="font-family: -apple-system, sans-serif; max-width: 480px; margin: 0 auto;">
      <h2 style="color: #111b16;">Reset your password</h2>
      <p style="color: #425740;">
        We received a request to reset your Personal Tracker password.
      </p>
      <p>
        <a href="{reset_url}"
           style="display: inline-block; background: #d9ff63; color: #111b16;
                  padding: 12px 20px; border-radius: 8px; font-weight: bold;
                  text-decoration: none;">
          Reset password
        </a>
      </p>
      <p style="color: #6d7f74; font-size: 13px;">
        This link expires in {settings.password_reset_token_minutes} minutes.
        If you didn't request this, you can safely ignore this email.
      </p>
    </div>
    """
    return await send_email(
        to_email=to_email,
        subject=subject,
        text_body=text_body,
        html_body=html_body,
    )
