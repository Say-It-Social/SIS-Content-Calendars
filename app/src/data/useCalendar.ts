import { useEffect, useMemo, useState } from 'react';
import { toView, watchCampaign, watchItems, watchLegacy, type Campaign, type Item, type LegacyEntry, type ViewItem } from './calendars';
import { watchClients, type Client } from './clients';
import { watchMembers, type Member } from './members';

export function useCalendar(cid: string) {
  const [campaign, setCampaign] = useState<Campaign | null | undefined>(undefined);
  const [items, setItems] = useState<Item[] | null>(null);
  const [legacy, setLegacy] = useState<Map<string, LegacyEntry>>(new Map());
  const [err, setErr] = useState('');
  useEffect(() => watchCampaign(cid, setCampaign, (e) => setErr(e.message)), [cid]);
  useEffect(() => watchItems(cid, setItems, (e) => setErr(e.message)), [cid]);
  useEffect(() => (campaign?.legacy ? watchLegacy(cid, setLegacy) : undefined), [cid, campaign?.legacy]);
  const view: ViewItem[] | null = useMemo(() => (items ? toView(items, legacy, campaign ?? null) : null), [items, legacy, campaign]);
  return { campaign, items: view, err };
}

export function useClient(slug: string) {
  const [clients, setClients] = useState<Client[] | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => watchClients(setClients, (e) => setErr(e.message)), []);
  return { client: clients ? clients.find((c) => c.id === slug) ?? null : undefined, err };
}

export function useMembers() {
  const [members, setMembers] = useState<Member[]>([]);
  useEffect(() => watchMembers(setMembers, () => setMembers([])), []);
  return members;
}

export function useClients() {
  const [clients, setClients] = useState<Client[] | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => watchClients(setClients, (e) => setErr(e.message)), []);
  return { clients, err };
}
