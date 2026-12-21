export type UserRole =
  | 'citizen'
  | 'university'
  | 'industry'
  | 'ngo'
  | 'government'
  | 'admin'

export type OrgType =
  | 'university'
  | 'industry'
  | 'startup'
  | 'ngo'
  | 'government'
  | 'csr'

export type VerificationStatus = 'pending' | 'verified' | 'rejected'

export interface Profile {
  id: string
  full_name: string
  role: UserRole
  phone: string | null
  avatar_url: string | null
  bio: string | null
  district: string | null
  state: string | null
  is_active: boolean
  created_at: string
  updated_at: string
}

export interface Organization {
  id: string
  name: string
  slug: string | null
  type: OrgType
  description: string | null
  website: string | null
  email: string | null
  phone: string | null
  address: string | null
  district: string | null
  state: string | null
  logo_url: string | null
  areas_served: string[]
  verification_status: VerificationStatus
  verified_at: string | null
  created_by: string
  created_at: string
}

export interface ChallengeCategory {
  id: string
  name: string
  slug: string
  description: string | null
  icon: string | null
  sort_order: number
  is_active: boolean
}
