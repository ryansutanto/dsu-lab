/** Phase 1 SQL contract, maintained alongside migrations. Public schema only.
 * Application roles have no direct write grants: Insert/Update deliberately use
 * never. All writes use typed RPCs; JSONB outcomes still need runtime validation.
 */
export type Json =
  | string | number | boolean | null
  | { [key: string]: Json | undefined }
  | Json[];

export type UserRole = "student" | "admin";
export type OperationalStatus = "active" | "maintenance";
export type BookingStatus = "confirmed" | "cancelled";
export type PublicPCStatus = "available" | "occupied" | "ending_soon" | "maintenance";

type ReadOnlyTable<Row, Relationships extends {
  foreignKeyName: string;
  columns: string[];
  isOneToOne: boolean;
  referencedRelation: string;
  referencedColumns: string[];
}[] = []> = {
  Row: Row;
  Insert: never;
  Update: never;
  Relationships: Relationships;
};

export type Database = {
  public: {
    Tables: {
      users: ReadOnlyTable<{
        id: string; email: string; full_name: string | null; role: UserRole;
        created_at: string; updated_at: string;
      }>;
      labs: ReadOnlyTable<{
        id: string; name: string; location_notes: string | null; is_active: boolean;
        created_at: string; updated_at: string;
      }>;
      computers: ReadOnlyTable<{
        id: string; lab_id: string; pc_number: number;
        operational_status: OperationalStatus; is_active: boolean;
        created_at: string; updated_at: string;
      }, [{
        foreignKeyName: "computers_lab_id_fkey"; columns: ["lab_id"];
        isOneToOne: false; referencedRelation: "labs"; referencedColumns: ["id"];
      }]>;
      lab_schedules: ReadOnlyTable<{
        id: string; lab_id: string; day_of_week: number;
        open_time: string; close_time: string; is_closed: boolean;
      }, [{
        foreignKeyName: "lab_schedules_lab_id_fkey"; columns: ["lab_id"];
        isOneToOne: false; referencedRelation: "labs"; referencedColumns: ["id"];
      }]>;
      bookings: ReadOnlyTable<{
        id: string; user_id: string | null; user_email_snapshot: string;
        computer_id: string; start_time: string; end_time: string;
        status: BookingStatus; cancelled_at: string | null;
        cancelled_by: string | null; cancellation_reason: string | null;
        created_at: string; updated_at: string;
      }, [{
        foreignKeyName: "bookings_user_id_fkey"; columns: ["user_id"];
        isOneToOne: false; referencedRelation: "users"; referencedColumns: ["id"];
      }, {
        foreignKeyName: "bookings_computer_id_fkey"; columns: ["computer_id"];
        isOneToOne: false; referencedRelation: "computers"; referencedColumns: ["id"];
      }, {
        foreignKeyName: "bookings_cancelled_by_fkey"; columns: ["cancelled_by"];
        isOneToOne: false; referencedRelation: "users"; referencedColumns: ["id"];
      }]>;
    };
    Views: { [_ in never]: never };
    Functions: {
      get_admin_inventory: { Args: Record<PropertyKey, never>; Returns: Json };
      get_admin_reservation_ledger: {
        Args: { p_email?: string; p_lab_id?: string | null; p_computer_id?: string | null; p_date_from?: string | null; p_date_to?: string | null; p_status?: string; p_page?: number };
        Returns: Json;
      };
      get_student_booking_context: {
        Args: { p_date?: string | null; p_duration_hours?: number };
        Returns: Json;
      };
      get_my_reservations: {
        Args: { p_view?: string; p_page?: number };
        Returns: Json;
      };
      get_signup_email_domains: {
        Args: Record<PropertyKey, never>;
        Returns: string[];
      };
      get_public_pc_status: {
        Args: Record<PropertyKey, never>;
        Returns: {
          computer_id: string; lab_id: string; lab_name: string; pc_number: number;
          effective_status: PublicPCStatus; occupied_until: string | null;
        }[];
      };
      reserve_pc: {
        Args: { p_computer_id: string; p_start_time: string; p_duration_hours: 1 | 2 };
        Returns: Json;
      };
      cancel_booking: {
        Args: { p_booking_id: string; p_reason?: string | null };
        Returns: Json;
      };
      admin_cancel_booking: {
        Args: { p_booking_id: string; p_reason?: string | null };
        Returns: Json;
      };
      get_maintenance_conflicts: {
        Args: { p_computer_id: string };
        Returns: {
          booking_id: string; user_email_snapshot: string;
          start_time: string; end_time: string;
        }[];
      };
      set_computer_maintenance: {
        Args: { p_computer_id: string; p_maintenance: boolean };
        Returns: Json;
      };
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};
