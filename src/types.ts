// 'client' = community member: active, but no access to the staff desk.
export type UserRole = 'staff' | 'admin' | 'volunteer' | 'client'
export type AccountStatus = 'active' | 'pending' | 'suspended'
/** 'Unknown' only for records copied from paper reports. */
export type DogSex = 'Female' | 'Male' | 'Unknown'
export type DogAge = 'Puppy' | 'Young Adult' | 'Adult' | 'Senior'
export type DogSize = 'Small' | 'Medium' | 'Large' | 'Unknown'
export type DogStatus =
  | 'Available'
  | 'Surrendered'
  | 'Under Treatment' // older records only
  | 'Pending Adoption'
  | 'Fostered'
  | 'Adopted'
  | 'Deceased'
export type AdoptionStatus = 'pending' | 'approved' | 'rejected'
export type DonationStatus = 'pending' | 'confirmed' | 'rejected'
export type DonationMethod = 'GCash' | 'GoTyme' | 'Bank Transfer' | 'Cash / Walk-in' | 'In-kind Donation'
export type MessageKind = 'contact' | 'adoption' | 'donation' | 'staff' | 'report'

export type Profile = {
  id: string
  username: string
  display_name: string
  email: string | null
  role: UserRole
  status: AccountStatus
  created_at: string
  bio?: string
  avatar_url?: string
}

/** A post on the Community feed, as returned by community_posts(). */
export type Post = {
  id: string
  body: string
  photo_url: string
  dog_id: string | null
  dog_name: string | null
  created_at: string
  author_id: string
  username: string
  display_name: string
  avatar_url: string
  is_shelter: boolean
  likes: number
  comments: number
  liked: boolean
  /** The signed-in person already follows the author. */
  following_author: boolean
  reposts: number
  /** The signed-in person reposted it. */
  reposted: boolean
  /** When this item appeared on the timeline (the post, or the repost). */
  item_at: string
  /** Set when this timeline item is someone's repost. */
  reposted_by_id: string | null
  reposted_by_username: string | null
  reposted_by_name: string | null
}

export type PostComment = {
  id: string
  body: string
  created_at: string
  /** Set on replies: the top-level comment they belong to. */
  parent_id: string | null
  author_id: string
  username: string
  display_name: string
  avatar_url: string
  is_shelter: boolean
}

export type CommunityProfile = {
  id: string
  username: string
  display_name: string
  avatar_url: string
  bio: string
  is_shelter: boolean
  joined: string
  posts: number
  followers: number
  following: number
  followed_by_me: boolean
}

export type Person = Pick<CommunityProfile, 'id' | 'username' | 'display_name' | 'avatar_url' | 'is_shelter'>

export type Dog = {
  id: string
  oso_id: string
  name: string
  sex: DogSex
  age: DogAge
  breed: string
  color: string
  size: DogSize
  status: DogStatus
  vax_5in1: boolean
  anti_rabies: boolean
  dewormed: boolean
  spayed: boolean
  temperament: string
  story: string
  photo_url: string
  visible: boolean
  mother_id: string | null
  intake_at: string
  died_at: string | null
  surrendered_at?: string | null
  /** Where the dog was found. Staff only: never shown on the public Adopt page. */
  found_at?: string
  /** Who rescued or brought the dog in. Staff only, like found_at. */
  rescued_by?: string
  /** Why the dog died (Deceased only). */
  death_cause?: DeathCause | null
  /** When the dog was adopted, for dogs marked adopted without an application. */
  adopted_at?: string | null
  /** e.g. 'Dog Monitoring Report' for records copied from a paper report (not counted as arrivals). */
  recorded_from?: string
}

/** Reasons offered when adding an intake. Older records may still say "Reported" or "Behavior". */
export const INTAKE_REASONS = ['Surrendered', 'Caught', 'Sick'] as const
export type IntakeReason = (typeof INTAKE_REASONS)[number] | 'Reported' | 'Behavior'

/** A dog that just arrived and can't be adopted yet (staff only). */
export type Intake = {
  id: string
  name: string
  sex: DogSex
  age: DogAge
  breed: string
  color: string
  size: DogSize
  photo_url: string
  reason: IntakeReason
  found_at: string
  rescued_by: string
  notes: string
  temperament: string
  vax_5in1: boolean
  anti_rabies: boolean
  dewormed: boolean
  spayed: boolean
  intake_at: string
  moved_at: string | null
  moved_to: 'Available' | 'Deceased' | null
  moved_dog_id: string | null
}

export type Adoption = {
  id: string
  dog_id: string
  applicant: string
  email: string
  phone: string
  address: string
  home: string
  pets: string
  note: string
  id_photo_url: string
  status: AdoptionStatus
  created_at: string
  decided_at?: string | null
  monthly_income?: string
  terms_accepted_at?: string | null
}

/** Monthly household income ranges asked on the adoption form. */
export const INCOME_RANGES = [
  'Below ₱10,000',
  '₱10,000 – ₱19,999',
  '₱20,000 – ₱29,999',
  '₱30,000 – ₱49,999',
  '₱50,000 and above',
] as const

export type Donation = {
  id: string
  name: string
  email: string
  amount: number
  purpose: string
  method: DonationMethod
  message: string
  dog_id: string | null
  status: DonationStatus
  reference_no: string
  receipt_path: string
  anonymous: boolean
  decided_at: string | null
  created_at: string
  /** Food & supplies donations (method 'In-kind Donation'). */
  items?: string
  delivery?: '' | 'Drop off' | 'Pick up'
  phone?: string
  preferred_date?: string | null
}

export type InboxMessage = {
  id: string
  name: string
  email: string
  subject: string
  body: string
  kind: MessageKind
  dog_id: string | null
  read: boolean
  created_at: string
}

export type Activity = {
  id: string
  text: string
  created_at: string
}

export const CARE_STATUSES: DogStatus[] = ['Available', 'Surrendered', 'Pending Adoption', 'Fostered']
/** Choices in the dog edit form. Surrendered moves the dog to the Intake page. */
export const ADD_STATUSES: DogStatus[] = ['Available', 'Surrendered']
/** Causes of death staff can pick; Natural cause is the default. */
export const DEATH_CAUSES = ['Natural cause', 'Old age', 'Hit and run / accident', 'Sickness / disease'] as const
export type DeathCause = (typeof DEATH_CAUSES)[number]

export const AGES: DogAge[] = ['Puppy', 'Young Adult', 'Adult', 'Senior']
export const SEXES: DogSex[] = ['Female', 'Male']
export const SIZES: DogSize[] = ['Small', 'Medium', 'Large']
