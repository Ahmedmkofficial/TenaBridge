'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { apiRequest } from '@/lib/api-client';

type Person = {
  id: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  email: string | null;
  status: string;
};
type Pharmacy = {
  id: string;
  name: string;
  licenseNumber: string;
  subCity: string;
  address: string;
  pharmacists: { user: Person }[];
};

const PERSON_FIELDS = [
  ['firstName', 'First name'],
  ['lastName', 'Last name'],
  ['phone', 'Phone (+2519…)'],
  ['email', 'Email (optional)'],
  ['password', 'Temporary password (8+ characters)'],
] as const;

const PHARMACY_FIELDS = [
  ['name', 'Pharmacy name'],
  ['licenseNumber', 'License number'],
  ['subCity', 'Sub-city'],
  ['address', 'Address'],
  ['pharmacyPhone', 'Pharmacy phone'],
  ['latitude', 'Latitude (e.g. 9.01)'],
  ['longitude', 'Longitude (e.g. 38.76)'],
] as const;

export default function AdminPage() {
  const [pharmacies, setPharmacies] = useState<Pharmacy[]>([]);
  const [view, setView] = useState<'pharmacists' | 'pharmacies'>('pharmacists');
  const [query, setQuery] = useState('');
  const [openId, setOpenId] = useState('');
  const [pharmacyId, setPharmacyId] = useState('');
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      setPharmacies(await apiRequest<Pharmacy[]>('/api/v1/admin/pharmacies'));
    } catch {
      setMessage('Could not load the list. Check that the API is running.');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const v = Object.fromEntries(new FormData(form)) as Record<string, string>;
    setSaving(true);
    setMessage('');
    try {
      await apiRequest('/api/v1/admin/pharmacists', {
        method: 'POST',
        body: JSON.stringify({
          firstName: v.firstName,
          lastName: v.lastName,
          phone: v.phone,
          email: v.email || undefined,
          password: v.password,
          ...(pharmacyId
            ? { pharmacyId }
            : {
                pharmacy: {
                  name: v.name,
                  licenseNumber: v.licenseNumber,
                  subCity: v.subCity,
                  address: v.address,
                  phone: v.pharmacyPhone,
                  latitude: Number(v.latitude),
                  longitude: Number(v.longitude),
                },
              }),
        }),
      });
      form.reset();
      setMessage('Pharmacist added.');
      await load();
    } catch {
      setMessage('Not added. Check the fields; phone, email and license number must be unused.');
    } finally {
      setSaving(false);
    }
  }

  async function setStatus(person: Person) {
    const status = person.status === 'ACTIVE' ? 'DEACTIVATED' : 'ACTIVE';
    try {
      await apiRequest(`/api/v1/admin/pharmacists/${person.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await load();
    } catch {
      setMessage('Could not change the account. Try again.');
    }
  }

  const q = query.trim().toLowerCase();

  function row(person: Person, pharmacy?: string) {
    return (
      <li key={person.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
        <div>
          <p className="font-semibold">
            {person.firstName} {person.lastName}
          </p>
          <p className="text-xs text-muted-foreground">
            {[pharmacy, person.phone, person.email].filter(Boolean).join(', ')}
            {person.status === 'ACTIVE' ? '' : ' (deactivated)'}
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void setStatus(person)}>
          {person.status === 'ACTIVE' ? 'Deactivate' : 'Reactivate'}
        </Button>
      </li>
    );
  }

  const people = pharmacies
    .flatMap((ph) => ph.pharmacists.map(({ user }) => ({ user, pharmacy: ph.name })))
    .filter(({ user }) =>
      `${user.firstName} ${user.lastName} ${user.phone ?? ''}`.toLowerCase().includes(q),
    );
  const shops = pharmacies.filter((ph) =>
    `${ph.name} ${ph.licenseNumber} ${ph.subCity}`.toLowerCase().includes(q),
  );

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-6">
      <h1 className="text-2xl font-bold">Manage pharmacists</h1>
      {message ? <p role="status">{message}</p> : null}

      <Card className="p-4">
        <form onSubmit={add} className="grid gap-3 sm:grid-cols-2">
          <h2 className="font-bold sm:col-span-2">Add a pharmacist</h2>
          {PERSON_FIELDS.map(([name, label]) => (
            <Input
              key={name}
              name={name}
              aria-label={label}
              placeholder={label}
              type={name === 'password' ? 'password' : 'text'}
              autoComplete={name === 'password' ? 'new-password' : 'off'}
              required={name !== 'email'}
            />
          ))}
          <Select
            aria-label="Pharmacy"
            value={pharmacyId}
            onChange={(e) => setPharmacyId(e.target.value)}
          >
            <option value="">New pharmacy</option>
            {pharmacies.map((ph) => (
              <option key={ph.id} value={ph.id}>
                {ph.name}
              </option>
            ))}
          </Select>
          {pharmacyId
            ? null
            : PHARMACY_FIELDS.map(([name, label]) => (
                <Input
                  key={name}
                  name={name}
                  aria-label={label}
                  placeholder={label}
                  type={name === 'latitude' || name === 'longitude' ? 'number' : 'text'}
                  step="any"
                  required
                />
              ))}
          <Button type="submit" loading={saving} className="sm:col-span-2">
            Add pharmacist
          </Button>
        </form>
      </Card>

      <div className="grid gap-3 sm:grid-cols-[220px_1fr]">
        <Select
          aria-label="View by"
          value={view}
          onChange={(e) => {
            setView(e.target.value as typeof view);
            setQuery('');
          }}
        >
          <option value="pharmacists">By pharmacist</option>
          <option value="pharmacies">By pharmacy</option>
        </Select>
        <Input
          type="search"
          aria-label="Filter"
          placeholder={view === 'pharmacists' ? 'Name or phone' : 'Pharmacy, license or sub-city'}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      {view === 'pharmacists' ? (
        <ul className="divide-y divide-border">
          {people.map(({ user, pharmacy }) => row(user, pharmacy))}
        </ul>
      ) : (
        shops.map((ph) => (
          <Card key={ph.id} className="p-4">
            <button
              type="button"
              aria-expanded={openId === ph.id}
              onClick={() => setOpenId(openId === ph.id ? '' : ph.id)}
              className="w-full text-left"
            >
              <span className="block font-bold">{ph.name}</span>
              <span className="text-xs text-muted-foreground">
                License {ph.licenseNumber}, {ph.address}, {ph.subCity}. Pharmacists:{' '}
                {ph.pharmacists.length}
              </span>
            </button>
            {openId === ph.id ? (
              <ul className="divide-y divide-border">
                {ph.pharmacists.map(({ user }) => row(user))}
              </ul>
            ) : null}
          </Card>
        ))
      )}

      {(view === 'pharmacists' ? people : shops).length === 0 ? <p>Nothing to show.</p> : null}
    </div>
  );
}
