import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema, Types } from 'mongoose';
import { EVENT_CATEGORIES, EVENT_RECURRENCE_FREQS } from '@nestwell/shared-types';
import type { EventCategory, EventRecurrenceFreq } from '@nestwell/shared-types';

export type EventDocument = Event & Document;

@Schema({ _id: false })
export class EventRecurrence {
  @Prop({
    type: String,
    enum: EVENT_RECURRENCE_FREQS,
    default: 'NONE',
  })
  freq: EventRecurrenceFreq;

  @Prop({ type: Number, default: 1 })
  interval: number;

  @Prop({ type: Date, default: null })
  until?: Date | null;
}

export const EventRecurrenceSchema = SchemaFactory.createForClass(EventRecurrence);

@Schema({ timestamps: { createdAt: true, updatedAt: false } })
export class Event {
  _id: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', required: true, index: true })
  userId: Types.ObjectId;

  @Prop({ required: true, trim: true })
  title: string;

  @Prop({
    type: String,
    enum: EVENT_CATEGORIES,
    default: 'REMINDER',
    index: true,
  })
  category: EventCategory;

  @Prop({ default: '', trim: true })
  description: string;

  @Prop({ default: '', trim: true })
  location: string;

  @Prop({ type: Date, required: true, index: true })
  startAt: Date;

  @Prop({ type: Date, default: null })
  endAt?: Date | null;

  @Prop({ type: Boolean, default: false })
  allDay: boolean;

  @Prop({ type: EventRecurrenceSchema, default: () => ({ freq: 'NONE', interval: 1, until: null }) })
  recurrence: EventRecurrence;

  createdAt: Date;
}

export const EventSchema = SchemaFactory.createForClass(Event);
EventSchema.index({ userId: 1, startAt: 1, endAt: 1 });
