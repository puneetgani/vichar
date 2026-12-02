import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { BadgeCheck, CircleCheck, Sparkles } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, Share, Text, TextInput, View } from 'react-native';

import { chatStyles as styles } from '@/components/chatStyles';
import { Avatar, Button, ErrorText } from '@/components/ui';
import { api, ApiError, type Message, type Pool } from '@/lib/api';
import { inviteMessage } from '@/lib/format';
import { avatarColor, colors, sellerNames } from '@/lib/theme';

function WithMentions({ body, own }: { body: string; own: boolean }) {
  const parts = body.split(/(@ai\b)/i);
  return (
    <Text style={[styles.body, own && styles.bodyOwn]}>
      {parts.map((part, index) =>
        part.toLowerCase() === '@ai' ? (
          <Text key={index} style={[styles.mention, own && styles.bodyOwn]}>
            {part}
          </Text>
        ) : (
          part
        ),
      )}
    </Text>
  );
}

export function Bubble({ message, own }: { message: Message; own: boolean }) {
  if (own) {
    return (
      <View style={styles.ownBubble}>
        <WithMentions body={message.body} own />
      </View>
    );
  }
  return (
    <View style={styles.row}>
      {message.is_ai ? (
        <View style={styles.aiAvatar}>
          <Sparkles color="#FFFFFF" size={15} strokeWidth={2} />
        </View>
      ) : (
        <Avatar name={message.author_name} size={30} />
      )}
      <View style={styles.bubble}>
        <Text style={[styles.author, { color: message.is_ai ? colors.primary : avatarColor(message.author_name) }]}>
          {message.author_name}
        </Text>
        <WithMentions body={message.body} own={false} />
      </View>
    </View>
  );
}

export function EventPill({ label }: { label: string }) {
  return (
    <View style={styles.event}>
      <Text style={styles.eventLabel}>{label}</Text>
    </View>
  );
}

export function ReadyCard({ message }: { message: Message }) {
  return (
    <View style={styles.readyCard}>
      <CircleCheck color="#FFFFFF" size={24} />
      <View style={styles.readyText}>
        <Text style={styles.readyAuthor}>Toli AI</Text>
        <Text style={styles.readyTitle}>The group is ready!</Text>
        <Text style={styles.readyBody}>{message.body}</Text>
      </View>
    </View>
  );
}

export function OfferCard({ message, poolId }: { message: Message; poolId: number }) {
  return (
    <View style={styles.aiCard}>
      <View style={styles.aiCardHeader}>
        <BadgeCheck color={colors.success} size={17} />
        <Text style={styles.aiCardTitle}>Verified seller offer</Text>
      </View>
      <View style={styles.aiCardBody}>
        <Text style={styles.body}>{message.body}</Text>
        <Button
          compact
          label="See all offers"
          onPress={() => router.push({ pathname: '/pools/[id]/info', params: { id: poolId } })}
          variant="secondary"
        />
      </View>
    </View>
  );
}

export function NudgeCard({
  message,
  pool,
  onAsk,
}: {
  message: Message;
  pool: Pool;
  onAsk: (question: string) => void;
}) {
  const [lead, ...rest] = message.body.split('\n\n');
  const seller = sellerNames[pool.category];
  return (
    <View style={styles.aiCard}>
      <View style={styles.aiCardHeader}>
        <Sparkles color={colors.primary} size={16} strokeWidth={2} />
        <Text style={styles.aiCardTitle}>Toli AI · Pool check-in</Text>
      </View>
      <View style={styles.aiCardBody}>
        <Text style={styles.nudgeLead}>{lead}</Text>
        {rest.length > 0 && <Text style={styles.body}>{rest.join('\n\n')}</Text>}
        <View style={styles.nudgeActions}>
          <View style={styles.nudgeAction}>
            <Button compact label="Share link" onPress={() => Share.share({ message: inviteMessage(pool) })} />
          </View>
          <View style={styles.nudgeAction}>
            <Pressable
              accessibilityRole="button"
              onPress={() => onAsk(`@ai list the questions we should ask the ${seller}`)}
              style={styles.askButton}>
              <Text style={styles.askLabel}>{seller[0].toUpperCase() + seller.slice(1)} questions</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </View>
  );
}

export function ReportCard({ message, poolId }: { message: Message; poolId: number }) {
  return (
    <View style={styles.aiCard}>
      <View style={styles.aiCardHeader}>
        <Sparkles color={colors.primary} size={16} strokeWidth={2} />
        <Text style={styles.aiCardTitle}>Toli AI · Seller report</Text>
      </View>
      <View style={styles.aiCardBody}>
        <Text numberOfLines={3} style={styles.body}>
          {message.body}
        </Text>
        <Button
          compact
          label="View full report"
          onPress={() =>
            router.push({
              pathname: '/pools/[id]/report/[reportId]',
              params: { id: poolId, reportId: message.report_id ?? 0 },
            })
          }
        />
      </View>
    </View>
  );
}

export function SellerDraft({ poolId, memberCount }: { poolId: number; memberCount: number }) {
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .getSellerDraft(poolId)
      .then(({ body }) => setDraft(body))
      .catch((caught) => setError(caught instanceof ApiError ? caught.message : 'Could not load the draft.'));
    // A new member changes the buyer count in the draft.
  }, [memberCount, poolId]);

  async function copy() {
    await Clipboard.setStringAsync(draft);
    setCopied(true);
  }

  return (
    <View style={styles.aiCard}>
      <View style={styles.aiCardHeader}>
        <Sparkles color={colors.primary} size={16} strokeWidth={2} />
        <Text style={styles.aiCardTitle}>Draft for sellers</Text>
        <Text style={styles.onlyYou}>Only you see this</Text>
      </View>
      <View style={styles.aiCardBody}>
        <ErrorText message={error} />
        {editing ? (
          <TextInput
            accessibilityLabel="Draft for sellers"
            multiline
            onChangeText={setDraft}
            style={[styles.body, styles.draftInput]}
            value={draft}
          />
        ) : (
          <Text selectable style={styles.body}>
            {draft}
          </Text>
        )}
        <View style={styles.nudgeActions}>
          <View style={styles.nudgeAction}>
            <Button compact label={copied ? 'Copied' : 'Copy'} onPress={copy} variant="secondary" />
          </View>
          <View style={styles.nudgeAction}>
            <Button
              compact
              label={editing ? 'Done' : 'Edit'}
              onPress={() => setEditing(!editing)}
              variant="secondary"
            />
          </View>
          <View style={styles.nudgeAction}>
            <Button compact label="Send" onPress={() => Share.share({ message: draft })} />
          </View>
        </View>
      </View>
    </View>
  );
}
