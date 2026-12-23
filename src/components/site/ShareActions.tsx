"use client";

import { useState } from "react";
import { Link as LinkIcon, Mail, MessageCircle } from "lucide-react";

export function ShareActions({ url, title, picks = [] }: { url: string; title: string; picks?: string[] }) {
  const [message, setMessage] = useState("");
  async function copyLink() {
    try {
      await navigator.clipboard.writeText(url);
      setMessage("Link copied");
    } catch {
      setMessage("Copy the address from your browser to share this story.");
    }
  }
  const plan = [title, ...picks.slice(0, 8).map((pick, i) => `${i + 1}. ${pick}`), "Who’s in?", url].join("\n");
  return (
    <div className="share-actions">
      <span className="eyebrow">Share</span>
      <button type="button" onClick={copyLink} aria-label="Copy article link">
        <LinkIcon size={16} />
      </button>
      <a
        href={`mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(url)}`}
        aria-label="Share article by email"
      >
        <Mail size={17} />
      </a>
      {picks.length > 0 && (
        <a className="share-group" href={`https://wa.me/?text=${encodeURIComponent(plan)}`} target="_blank" rel="noopener noreferrer">
          <MessageCircle size={16} aria-hidden="true" /> Send to the group chat
        </a>
      )}
      <span className="share-status" role="status">
        {message}
      </span>
    </div>
  );
}
