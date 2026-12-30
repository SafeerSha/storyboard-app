import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import type { EmbeddingEntityType } from '../../common/services/embeddings.service.js';

const ALLOWED_ENTITY_TYPES: readonly EmbeddingEntityType[] = [
  'project',
  'story',
  'epic',
  'note',
  'task',
  'meeting',
  'inbox_item',
  'inbox_insight',
];

export class GenerateStoriesDto {
  @IsUUID()
  projectId!: string;

  @IsOptional()
  @IsUUID()
  epicId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  requirement?: string;

  @IsOptional()
  @IsBoolean()
  save?: boolean;
}

export class SemanticSearchDto {
  @IsString()
  @MinLength(2)
  @MaxLength(500)
  query!: string;

  @IsOptional()
  @IsUUID()
  projectId?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(ALLOWED_ENTITY_TYPES.length)
  @IsIn(ALLOWED_ENTITY_TYPES, { each: true })
  entityTypes?: EmbeddingEntityType[];

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(20)
  limit?: number;
}

export class BotChatDto {
  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  message!: string;

  @IsOptional()
  @IsUUID()
  conversationId?: string;

  @IsOptional()
  @IsUUID()
  projectId?: string;

  @IsOptional()
  @IsBoolean()
  allowWrites?: boolean;

  @IsOptional()
  @IsIn(['en-IN', 'en-US', 'ml-IN'])
  lang?: 'en-IN' | 'en-US' | 'ml-IN';
}

export class UpdateAvatarStickerDto {
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(7)
  avatarSticker!: number | null;
}
