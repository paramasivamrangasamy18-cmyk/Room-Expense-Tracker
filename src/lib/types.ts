export type MemberInfo = {
  id: string;
  name: string;
  hasAccount: boolean;
  oddMan: boolean;
  joinedOn: string;
  leftOn: string | null;
};

export type ChargeInfo = {
  id: string;
  name: string;
  category: string;
  paidBy: string | null;
  varies: boolean;
  startMonth: string;
  endMonth: string | null;
  amounts: { fromMonth: string; amount: number }[];
};

export type RoomDetail = {
  room: { id: string; name: string; inviteCode?: string; fundKeeperId: string | null };
  isAdmin: boolean;
  myMemberId: string;
  members: MemberInfo[];
  charges: ChargeInfo[];
  categories: string[];
};

export type EntryInfo = {
  id: string;
  spentOn: string;
  month: string;
  description: string;
  category: string;
  amount: number;
  isCommon: boolean;
  paidBy: string | null;
  paidByFund: boolean;
  skipped: boolean;
  chargeId: string | null;
  people: string[];
};

export type PersonResult = {
  memberId: string;
  name: string;
  oddMan: boolean;
  inCommon: boolean;
  commonShare: number;
  specifiedShare: number;
  totalShare: number;
  paid: number;
  settledOut: number;
  settledIn: number;
  balance: number;
};

export type MonthData = {
  month: string;
  summary: {
    commonTotal: number;
    specifiedTotal: number;
    fundSpent: number;
    regularCount: number;
    oddManCount: number;
    commonShare: number;
    fundCollected: number;
    people: PersonResult[];
    fundKeeperId: string | null;
    transfers: { from: string; to: string; amount: number }[];
    warnings: string[];
  };
  fund: { before: number; collected: number; spent: number; after: number };
  entries: EntryInfo[];
  payments: { id: string; from: string; to: string; amount: number }[];
  pendingCharges: { id: string; name: string; category: string; paidBy: string | null }[];
  prevMonth: string;
  nextMonth: string;
};
