export interface ApiLocation {
  id: number;
  name: string;
  code: string;
  address?: string | null;
  contactNumber?: string | null;
  gstNumber?: string | null;
  /** The shop's first branch. */
  isMain?: boolean;
  stockKey?: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CreateLocationDto {
  name: string;
  code: string;
  address?: string;
  contactNumber?: string;
  gstNumber?: string;
  isActive?: boolean;
}

export type UpdateLocationDto = Partial<CreateLocationDto>;
