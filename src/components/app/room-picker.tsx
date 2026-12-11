import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/app/action-form";

/** GET form for choosing a classroom and date (works without JavaScript). */
export function RoomPicker({ rooms, room, date, showDate = true }: { rooms: { id: string; name: string; branchName: string }[]; room?: string; date?: string; showDate?: boolean }) {
  return (
    <form method="get" className="flex flex-wrap items-end gap-2">
      <label className="space-y-1 text-[13px] font-medium text-charcoal-700">
        <span className="block">Qrup</span>
        <NativeSelect name="qrup" defaultValue={room} className="min-w-52">{rooms.map((r) => <option key={r.id} value={r.id}>{r.name} · {r.branchName}</option>)}</NativeSelect>
      </label>
      {showDate && (
        <label className="space-y-1 text-[13px] font-medium text-charcoal-700">
          <span className="block">Tarix</span>
          <Input type="date" name="tarix" defaultValue={date} className="w-44" />
        </label>
      )}
      <Button type="submit" variant="outline">Göstər</Button>
    </form>
  );
}
