import { Injectable, NotFoundException, BadRequestException, ConflictException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { LendBorrow, LendBorrowDocument, LendBorrowEntry } from './schemas/lend-borrow.schema';
import { Party, PartyDocument } from '../party/schemas/party.schema';
import { CreateLendBorrowDto } from './dto/create-lend-borrow.dto';
import { AddEntryDto } from './dto/add-entry.dto';
import { SettleEntryDto } from './dto/settle-entry.dto';
import { calculateEntryBalances } from './entry-balance';

@Injectable()
export class LendBorrowService {
  constructor(
    @InjectModel(LendBorrow.name)
    private readonly lendBorrowModel: Model<LendBorrowDocument>,
    @InjectModel(Party.name)
    private readonly partyModel: Model<PartyDocument>,
  ) {}

  private calculateBalance(entries: Array<{ type: string; amount: number }>): number {
    return entries.reduce((acc, curr) => {
      if (curr.type === 'LEND') {
        return acc + curr.amount;
      } else if (curr.type === 'BORROW') {
        return acc - curr.amount;
      }
      return acc;
    }, 0);
  }

  async findAll(userId: string) {
    const ledgers = await this.lendBorrowModel
      .find({ userId: new Types.ObjectId(userId) })
      .populate('partyId')
      .sort({ createdAt: -1 })
      .exec();
    return ledgers.map((ledger) => this.withEntryBalances(ledger));
  }

  private async findRecord(userId: string, id: string): Promise<LendBorrowDocument> {
    const record = await this.lendBorrowModel
      .findOne({ _id: new Types.ObjectId(id), userId: new Types.ObjectId(userId) })
      .populate('partyId')
      .exec();
    if (!record) {
      throw new NotFoundException('Lend/Borrow ledger not found');
    }
    return record;
  }

  async findOne(userId: string, id: string) {
    return this.withEntryBalances(await this.findRecord(userId, id));
  }

  private withEntryBalances(ledger: LendBorrowDocument) {
    const result = ledger.toObject();
    const remainingByEntry = calculateEntryBalances(result.entries);
    return {
      ...result,
      entries: result.entries.map((entry) => ({
        ...entry,
        remainingAmount: remainingByEntry.get(String(entry._id)) ?? 0,
      })),
    };
  }

  async create(userId: string, dto: CreateLendBorrowDto) {
    const party = await this.partyModel.findOne({
      _id: new Types.ObjectId(dto.partyId),
      userId: new Types.ObjectId(userId),
    });
    if (!party) {
      throw new NotFoundException('Party not found');
    }

    const existing = await this.lendBorrowModel.findOne({
      userId: new Types.ObjectId(userId),
      partyId: new Types.ObjectId(dto.partyId),
    });
    if (existing) {
      throw new ConflictException('Ledger for this party already exists');
    }

    const record = new this.lendBorrowModel({
      userId: new Types.ObjectId(userId),
      partyId: new Types.ObjectId(dto.partyId),
      entries: [],
      balance: 0,
    });
    await record.save();
    return this.findOne(userId, String(record._id));
  }

  async addEntry(userId: string, id: string, dto: AddEntryDto) {
    const ledger = await this.findRecord(userId, id);
    const newEntry = {
      _id: new Types.ObjectId(),
      type: dto.type,
      amount: dto.amount,
      date: dto.date ? new Date(dto.date) : new Date(),
      note: dto.note ?? '',
      isSettlement: false,
      createdAt: new Date(),
    };

    ledger.entries.push(newEntry);
    ledger.balance = this.calculateBalance(ledger.entries);
    await ledger.save();
    return this.findOne(userId, id);
  }

  async settle(userId: string, id: string, dto: SettleEntryDto) {
    const ledger = await this.findRecord(userId, id);
    const currentBalance = ledger.balance;

    if (currentBalance === 0) {
      throw new BadRequestException('Balance is already 0. No settlement required.');
    }

    let settleAmount: number;
    if (dto.amount !== undefined) {
      if (dto.amount <= 0) {
        throw new BadRequestException('Settlement amount must be positive');
      }
      if (dto.amount > Math.abs(currentBalance)) {
        throw new BadRequestException(
          `Settlement amount (${dto.amount}) cannot exceed current outstanding balance (${Math.abs(currentBalance)})`,
        );
      }
      settleAmount = dto.amount;
    } else {
      settleAmount = Math.abs(currentBalance);
    }

    // Append-only settlement logic:
    // If balance > 0 (they owe you), repayment acts as BORROW to reduce balance.
    // If balance < 0 (you owe them), repayment acts as LEND to increase balance towards 0.
    const settlementType: 'BORROW' | 'LEND' = currentBalance > 0 ? 'BORROW' : 'LEND';

    const settlementEntry: LendBorrowEntry = {
      _id: new Types.ObjectId(),
      type: settlementType,
      amount: settleAmount,
      date: dto.date ? new Date(dto.date) : new Date(),
      note: dto.note?.trim() || 'Settlement payment',
      isSettlement: true,
      createdAt: new Date(),
    };

    ledger.entries.push(settlementEntry);
    ledger.balance = this.calculateBalance(ledger.entries);
    await ledger.save();
    return this.findOne(userId, id);
  }
}
