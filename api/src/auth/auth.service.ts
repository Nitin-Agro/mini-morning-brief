import { ConflictException, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { randomBytes } from 'node:crypto';
import type pg from 'pg';
import { PG_POOL } from '../database/database.module.js';
import type { LoginDto, RegisterDto, UserDto } from './auth.dto.js';
import { hashPassword, verifyPassword } from './password.js';

const UNIQUE_VIOLATION = '23505';

interface UserRow {
  id: string;
  email: string;
  name: string;
  password_hash: string;
}

const toDto = (row: Pick<UserRow, 'id' | 'email' | 'name'>): UserDto => ({
  id: row.id,
  email: row.email,
  name: row.name,
});

@Injectable()
export class AuthService {
  /** Compared against when the email is unknown, so both failure paths take the same time. */
  private readonly dummyHash = hashPassword(randomBytes(16).toString('hex'));

  constructor(
    @Inject(PG_POOL) private readonly db: pg.Pool,
    private readonly jwt: JwtService,
  ) {}

  async register(dto: RegisterDto): Promise<UserDto> {
    const passwordHash = await hashPassword(dto.password);
    try {
      const { rows } = await this.db.query<UserRow>(
        'INSERT INTO users (email, name, password_hash) VALUES ($1, $2, $3) RETURNING id, email, name',
        [dto.email, dto.name, passwordHash],
      );
      return toDto(rows[0]);
    } catch (error) {
      if ((error as { code?: string }).code === UNIQUE_VIOLATION) {
        throw new ConflictException('An account with this email already exists. Try signing in instead.');
      }
      throw error;
    }
  }

  async login(dto: LoginDto): Promise<UserDto> {
    const { rows } = await this.db.query<UserRow>(
      'SELECT id, email, name, password_hash FROM users WHERE lower(email) = $1',
      [dto.email],
    );
    const user = rows[0];
    const valid = await verifyPassword(dto.password, user?.password_hash ?? (await this.dummyHash));
    if (!user || !valid) {
      throw new UnauthorizedException('Email or password is incorrect.');
    }
    return toDto(user);
  }

  async findUser(id: string): Promise<UserDto | null> {
    const { rows } = await this.db.query<UserRow>('SELECT id, email, name FROM users WHERE id = $1', [id]);
    return rows[0] ? toDto(rows[0]) : null;
  }

  signSession(user: UserDto): Promise<string> {
    return this.jwt.signAsync({ sub: user.id, email: user.email });
  }
}
