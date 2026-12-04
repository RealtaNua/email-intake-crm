import { LocalTime } from "@/components/local-time";
import { formatPhone, senderLabel } from "@/lib/channels";

type Message = {
  direction: "inbound" | "outbound";
  channel?: "email" | "whatsapp" | null;
  subject: string | null;
  body_plain: string | null;
  body_full?: string | null;
  sender_name: string | null;
  sender_email: string | null;
  sender_phone?: string | null;
  recipient: string | null;
  received_at: string;
};

/**
 * Renders a stored message the way it actually looked: an email as an email
 * (header block, body, sign-off), a WhatsApp message as a chat message
 * (sender, time, text).
 *
 * No model call is involved. Every field here was captured at intake.
 *
 * The email body prefers body_full (unstripped, keeps the sender's own
 * sign-off) and falls back to body_plain (Mailgun's stripped-text) for
 * messages stored before body_full existed, or ones logged by hand.
 *
 * The attribution line is added only when the body does not already end with
 * the sender's own sign-off. Appending "Thanks and regards, X" to a message
 * whose author never wrote it would be putting words in their mouth, in a
 * record used to decide how to reply to them.
 */
export function MessageView({ message }: { message: Message }) {
  const body = (message.body_full || message.body_plain || "").trim();
  const who = senderLabel(message);

  if (message.channel === "whatsapp") {
    return (
      <div className="rounded-lg bg-slate-50 p-4 text-sm">
        <p className="text-xs text-slate-500">
          <span className="font-medium text-slate-700">{who}</span>
          {message.sender_name && message.sender_phone ? ` · ${formatPhone(message.sender_phone)}` : ""}
          {" · "}
          <LocalTime iso={message.received_at} />
          {" · WhatsApp"}
        </p>
        <div className="mt-2 whitespace-pre-wrap font-sans text-slate-700">
          {body || "(empty message)"}
        </div>
      </div>
    );
  }

  // Cheap check: does the closing already name them?
  const tail = body.slice(-160).toLowerCase();
  const firstName = who.split(/[\s<@]/)[0]?.toLowerCase() ?? "";
  const alreadySigned = firstName.length > 1 && tail.includes(firstName);

  return (
    <div className="rounded-lg bg-slate-50 p-4 text-sm">
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 border-b border-slate-200 pb-3 text-xs">
        <dt className="text-slate-400">Subject</dt>
        <dd className="font-medium text-slate-800">{message.subject || "(no subject)"}</dd>

        <dt className="text-slate-400">From</dt>
        <dd className="truncate text-slate-600">
          {message.sender_name ? `${message.sender_name} ` : ""}
          {message.sender_email ? <>&lt;{message.sender_email}&gt;</> : null}
        </dd>

        {message.recipient ? (
          <>
            <dt className="text-slate-400">To</dt>
            <dd className="truncate text-slate-600">{message.recipient}</dd>
          </>
        ) : null}

        <dt className="text-slate-400">Date</dt>
        <dd className="text-slate-600">
          <LocalTime iso={message.received_at} />
        </dd>
      </dl>

      <div className="whitespace-pre-wrap pt-3 font-sans text-slate-700">
        {body || "(empty message)"}
      </div>

      {!alreadySigned && body ? (
        <p className="mt-4 text-slate-500">
          — {who}
        </p>
      ) : null}
    </div>
  );
}

/**
 * The small channel tag on a timeline line. Neutral grey on purpose: every
 * colour in this app already means something (CLAUDE.md, "Colour carries
 * meaning"), and the channel is metadata, not a status.
 */
export function ChannelTag({ channel }: { channel?: string | null }) {
  return (
    <span className="mr-1.5 rounded bg-slate-100 px-1.5 py-0.5 align-[1px] text-[10px] font-medium uppercase tracking-wide text-slate-500">
      {channel === "whatsapp" ? "WhatsApp" : "Email"}
    </span>
  );
}
