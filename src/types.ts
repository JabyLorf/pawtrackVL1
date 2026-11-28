// 'client' = community member: active, but no access to the staff desk.
export type UserRole = 'staff' | 'admin' | 'volunteer' | 'client'
export type AccountStatus = 'active' | 'pending' | 'suspended'
export type DogSex = 'Female' | 'Male'
export type DogAge = 'Puppy' | 'Young Adult' | 'Adult' | 'Senior'
export type DogSize = 'Small' | 'Medium' | 'Large'
export type DogStatus =
  | 'Available'
  | 'Under Treatment'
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
}

export const INTAKE_REASONS = ['Under treatment', 'Injured', 'Sick', 'Quarantine', 'Too young', 'Behavior assessment', 'Other'] as const
export type IntakeReason = (typeof INTAKE_REASONS)[number]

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
}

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

export const CARE_STATUSES: DogStatus[] = ['Available', 'Under Treatment', 'Pending Adoption', 'Fostered']
export const ADD_STATUSES: DogStatus[] = ['Available', 'Under Treatment']
export const AGES: DogAge[] = ['Puppy', 'Young Adult', 'Adult', 'Senior']
export const SEXES: DogSex[] = ['Female', 'Male']
export const SIZES: DogSize[] = ['Small', 'Medium', 'Large']

// ---------------------------------------------------------------------------
// Pet owner registration (Ormoc City Veterinary Office format) and
// vaccination & service records.
// ---------------------------------------------------------------------------
export type Barangay = { no: number; name: string; code: string }

export type PetOwner = {
  id: string
  full_name: string
  age: number | null
  gender: '' | 'Male' | 'Female'
  phone: string
  barangay: string
  purok: string
  street: string
  notes: string
  adoption_id: string | null
  registered_at: string
  created_at: string
}

export type Species = 'Dog' | 'Cat'

export type Pet = {
  id: string
  owner_id: string
  reg_no: string
  name: string
  species: Species
  sex: 'Male' | 'Female'
  age: string
  birthday: string | null
  color: string
  breed: string
  microchip: string
  spayed: boolean
  dog_id: string | null
  registered_at: string
  created_at: string
}

export const SERVICE_TYPES = [
  'Anti-rabies vaccine', '5-in-1 vaccine', 'Other vaccine', 'Deworming',
  'Spay / neuter', 'Check-up', 'Treatment', 'Grooming', 'Other',
] as const
export type ServiceType = (typeof SERVICE_TYPES)[number]

/** How long until the next dose is usually due, in days (used to suggest a date). */
export const SERVICE_REPEAT_DAYS: Partial<Record<ServiceType, number>> = {
  'Anti-rabies vaccine': 365,
  '5-in-1 vaccine': 365,
  Deworming: 90,
}

export type VetService = {
  id: string
  dog_id: string | null
  intake_id: string | null
  pet_id: string | null
  service: ServiceType
  given_on: string
  next_due: string | null
  given_by: string
  notes: string
  created_at: string
}
